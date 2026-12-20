'use client';

/**
 * Keeps a named screen's settings in step with its `displays` row (#690).
 *
 * The browser copy (localStorage) is what every part of the app reads, so it
 * stays where it is. This module reconciles it with the row:
 *
 *   - A change made on the screen is sent up within a few seconds. Rather than
 *     hook every place that writes a setting, it compares the browser's values
 *     with the last ones it agreed with the server (the "base"), so a setting
 *     written straight to localStorage is caught as surely as one written
 *     through the shared store.
 *   - A change made from another device moves the row's settingsUpdatedAt. The
 *     heartbeat reports it, the screen fetches the settings, writes the new
 *     values into the browser copy and reloads once, so that code which reads
 *     a setting only when it mounts sees the new value too.
 *
 * Both directions are one request: send what changed here, get back the
 * settings as stored. The server merges per key, so an edit here and one from
 * a phone to different settings both survive. Two edits to the same setting:
 * the later one wins.
 *
 * Light or dark is kept as Light or Dark, never "follow the system" (#1340):
 * a laptop editing the screen cannot know the wall's system setting, so the
 * wall settles it before each round, as what it shows now.
 */
import { readStored, writeStored } from '@/lib/hooks/useStoredValue';
import { DARK_AT_NIGHT, householdDefaultMode } from '@/lib/themes/themeMode';
import { diffSettings, SCREEN_SETTING_KEYS, type ScreenSettings } from './screenSettings';
import { samePlan, type ScreenPlan, type ScreenSwitch } from '@/lib/screenSwitches';

/** The settings this browser last agreed with the server on, and for which screen. */
const BASE_KEY = 'prism:display-sync-base';
/** When this tab last reloaded to apply a remote edit, so it cannot loop. */
const RELOADED_AT_KEY = 'prism:display-sync-reloaded-at';
const MIN_RELOAD_GAP_MS = 60 * 1000;

export type SyncBase = {
  displayId: string;
  /** The dashboard it shows (#1282); null or missing is the household default. */
  dashboardId?: string | null;
  /** The dashboard it shows while turned upright (#1569); missing is the same as dashboardId. */
  portraitDashboardId?: string | null;
  /** Dashboards it switches to for a while; missing is none. */
  switches?: ScreenSwitch[];
  settings: ScreenSettings;
  settingsUpdatedAt: string | null;
};

export function readLocalSettings(): ScreenSettings {
  const out: ScreenSettings = {};
  for (const key of SCREEN_SETTING_KEYS) {
    const raw = readStored(key);
    if (raw !== null) out[key] = raw;
  }
  return out;
}

const THEME_KEY = 'prism-theme';
const DARK_QUERY = '(prefers-color-scheme: dark)';

/**
 * The Light or Dark a named screen stores in place of what it has (#1340), or
 * null when it already has one. `system` becomes what the system says now; no
 * value (or one nobody wrote) becomes what the screen shows now, which is the
 * household's "New screens start as", copied once. Light by day, dark at night
 * (#1415) is kept as it is, and copied as it is when the household starts new
 * screens on it: it depends only on the screen's own night, which a laptop
 * can know.
 */
export function concreteThemeMode(
  stored: string | null, systemDark: boolean, showsDark: boolean, householdDefault: string = 'system',
): 'light' | 'dark' | typeof DARK_AT_NIGHT | null {
  if (stored === 'light' || stored === 'dark' || stored === DARK_AT_NIGHT) return null;
  if (stored === 'system') return systemDark ? 'dark' : 'light';
  if (householdDefault === DARK_AT_NIGHT) return DARK_AT_NIGHT;
  return showsDark ? 'dark' : 'light';
}

function themeToSettle(): ReturnType<typeof concreteThemeMode> {
  try {
    return concreteThemeMode(
      readStored(THEME_KEY),
      window.matchMedia(DARK_QUERY).matches,
      document.documentElement.classList.contains('dark'),
      householdDefaultMode(),
    );
  } catch {
    return null;
  }
}

/** Write this screen's light or dark as one a named screen keeps, if it is not one yet. */
export function settleThemeMode(): void {
  const next = themeToSettle();
  if (next) writeStored(THEME_KEY, next);
}

export function loadBase(): SyncBase | null {
  try {
    const raw = localStorage.getItem(BASE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SyncBase;
    return parsed && typeof parsed.displayId === 'string' && parsed.settings ? parsed : null;
  } catch {
    return null;
  }
}

function saveBase(base: SyncBase | null): void {
  try {
    if (base) localStorage.setItem(BASE_KEY, JSON.stringify(base));
    else localStorage.removeItem(BASE_KEY);
  } catch {
    // Storage refused: the next sync starts over as a first sync, which is safe.
  }
}

/** The dashboard and switches in a base, as a plan; missing parts are the defaults. */
export function planOf(base: Pick<SyncBase, 'dashboardId' | 'portraitDashboardId' | 'switches'> | null): ScreenPlan {
  return { dashboardId: base?.dashboardId ?? null, portraitDashboardId: base?.portraitDashboardId ?? null, switches: base?.switches ?? [] };
}

/** Forget the base, e.g. when this browser is named, renamed into another screen, or forgotten. */
export function resetSyncBase(): void {
  saveBase(null);
}

/** Does this browser have changes the server has not seen? */
export function hasLocalChanges(): boolean {
  const base = loadBase();
  if (!base || themeToSettle() !== null) return true;
  return Object.keys(diffSettings(base.settings, readLocalSettings())).length > 0;
}

type SyncResponse = {
  displayId: string;
  dashboardId?: string | null;
  portraitDashboardId?: string | null;
  switches?: ScreenSwitch[];
  settings: ScreenSettings;
  settingsUpdatedAt: string | null;
};

export type SyncResult = {
  /** Keys whose value came from the server. */
  applied: string[];
  /** The screen was given another dashboard or other switches elsewhere since the last sync. */
  planChanged: boolean;
};

async function post(changes: Record<string, string | null>, baseDisplayId: string | null): Promise<SyncResponse | null> {
  const res = await fetch('/api/displays/current/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ changes, baseDisplayId }),
  });
  if (res.status === 404) {
    // No longer a named screen (removed elsewhere); the server cleared the cookie.
    resetSyncBase();
    return null;
  }
  if (!res.ok) return null;
  return res.json();
}

/**
 * One round: send this screen's changes, apply the server's. Says what came
 * from the server, so the caller can decide to reload.
 *
 * With no base, everything this browser has is sent, and the server decides
 * (see the settings route): a screen with nothing stored takes it, a screen
 * with settings already keeps them. The same holds when the base belongs to
 * another screen, which the server sees from baseDisplayId.
 */
export async function syncScreenSettings(): Promise<SyncResult> {
  settleThemeMode();
  const base = loadBase();
  const local = readLocalSettings();

  const result = await post(base ? diffSettings(base.settings, local) : local, base?.displayId ?? null);
  if (!result) return { applied: [], planChanged: false };

  // A setting changed here while the request was out keeps its new value: it
  // differs from the base saved below, so the next round sends it. Writing
  // the server's older value over it lost the change for good.
  const now = readLocalSettings();
  const applied: string[] = [];
  for (const [key, value] of Object.entries(diffSettings(now, result.settings))) {
    const k = key as keyof ScreenSettings;
    if (now[k] !== local[k]) continue;
    writeStored(key, value ?? null);
    applied.push(key);
  }

  const plan = planOf(result);
  const planChanged = base?.displayId === result.displayId && !samePlan(planOf(base), plan);
  saveBase({
    displayId: result.displayId,
    ...plan,
    settings: result.settings,
    settingsUpdatedAt: result.settingsUpdatedAt,
  });
  return { applied, planChanged };
}

/**
 * Reload to apply remote values, at most once a minute per tab. With `href`,
 * load that page instead of the current one.
 */
export function reloadForRemoteChange(href?: string): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_AT_KEY) ?? 0);
    if (Date.now() - last < MIN_RELOAD_GAP_MS) return false;
    sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()));
  } catch {
    // No session storage: reloading anyway is better than showing stale settings.
  }
  if (href) window.location.assign(href);
  else window.location.reload();
  return true;
}
