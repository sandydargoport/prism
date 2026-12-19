/**
 * @jest-environment jsdom
 */
/**
 * A named screen's side of settings sync (#690): it sends what changed on the
 * screen, takes what was changed elsewhere, and says so, against a stand-in
 * server that merges the way the real route does.
 */
import { concreteThemeMode, loadBase, hasLocalChanges, syncScreenSettings, resetSyncBase } from '../displaySettingsSync';
import type { ScreenSwitch } from '@/lib/screenSwitches';
import { mergeSettings, type ScreenSettings } from '../screenSettings';

const KITCHEN = '22222222-2222-4222-8222-222222222222';
const HALL = '33333333-3333-4333-8333-333333333333';

// The stand-in server: one screen's row.
let row: { id: string; dashboardId: string | null; switches: ScreenSwitch[]; settings: ScreenSettings; updatedAt: string | null };
let requests: Array<{ changes: Record<string, string | null>; baseDisplayId: string | null }>;
let status = 200;

beforeEach(() => {
  localStorage.clear();
  row = { id: KITCHEN, dashboardId: null, switches: [], settings: {}, updatedAt: null };
  requests = [];
  status = 200;
  global.fetch = jest.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    requests.push(body);
    if (status !== 200) return { ok: false, status } as Response;
    const firstSync = body.baseDisplayId !== row.id;
    const adopting = firstSync && Object.keys(row.settings).length > 0;
    if (!adopting && Object.keys(body.changes).length > 0) {
      row.settings = mergeSettings(row.settings, body.changes);
      row.updatedAt = new Date().toISOString();
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ displayId: row.id, dashboardId: row.dashboardId, switches: row.switches, settings: row.settings, settingsUpdatedAt: row.updatedAt }),
    } as Response;
  }) as jest.Mock;
});

describe('syncScreenSettings', () => {
  it('a newly named screen sends everything it has, and the row takes it', async () => {
    localStorage.setItem('prism-screensaver-timeout', '300');
    localStorage.setItem('prism-perf-mode', 'true');
    localStorage.setItem('prism-theme', 'dark');
    localStorage.setItem('prism-quick-edit', 'on'); // not a screen setting

    const result = await syncScreenSettings();
    expect(requests[0]).toEqual({
      changes: { 'prism-screensaver-timeout': '300', 'prism-perf-mode': 'true', 'prism-theme': 'dark' },
      baseDisplayId: null,
    });
    expect(row.settings).toEqual({ 'prism-screensaver-timeout': '300', 'prism-perf-mode': 'true', 'prism-theme': 'dark' });
    expect(result).toEqual({ applied: [], planChanged: false });
    expect(loadBase()?.displayId).toBe(KITCHEN);
    expect(hasLocalChanges()).toBe(false);
  });

  it('afterwards sends only what changed on the screen', async () => {
    localStorage.setItem('prism-screensaver-timeout', '300');
    await syncScreenSettings();

    localStorage.setItem('prism-screensaver-drift', 'off');
    localStorage.removeItem('prism-screensaver-timeout');
    expect(hasLocalChanges()).toBe(true);
    await syncScreenSettings();
    expect(requests[1]).toEqual({
      changes: { 'prism-screensaver-timeout': null, 'prism-screensaver-drift': 'off' },
      baseDisplayId: KITCHEN,
    });
    expect(row.settings).toEqual({ 'prism-screensaver-drift': 'off' });
  });

  it('takes an edit made from another device, without undoing its own', async () => {
    localStorage.setItem('prism-screensaver-timeout', '300');
    await syncScreenSettings();

    row.settings = { ...row.settings, 'prism-perf-mode': 'true' }; // edited from a phone
    localStorage.setItem('prism-screensaver-drift', 'off'); // edited on the screen

    const result = await syncScreenSettings();
    expect(result.applied).toEqual(['prism-perf-mode']);
    expect(localStorage.getItem('prism-perf-mode')).toBe('true');
    expect(row.settings).toEqual({
      'prism-screensaver-timeout': '300', 'prism-perf-mode': 'true', 'prism-screensaver-drift': 'off',
    });
  });

  it('a browser taking over a screen gets its settings, and its own are not sent up', async () => {
    row.settings = { 'prism-screensaver-timeout': '600', 'prism-orientation-override': 'portrait' };
    localStorage.setItem('prism-screensaver-timeout', '60');
    localStorage.setItem('prism-perf-mode', 'true');

    const result = await syncScreenSettings();
    expect(row.settings).toEqual({ 'prism-screensaver-timeout': '600', 'prism-orientation-override': 'portrait' });
    expect(localStorage.getItem('prism-screensaver-timeout')).toBe('600');
    expect(localStorage.getItem('prism-orientation-override')).toBe('portrait');
    expect(localStorage.getItem('prism-perf-mode')).toBeNull();
    expect(result.applied.sort()).toEqual(
      ['prism-orientation-override', 'prism-perf-mode', 'prism-screensaver-timeout'],
    );
  });

  it('a base left from another screen counts as a first sync', async () => {
    localStorage.setItem('prism-screensaver-timeout', '60');
    row.id = HALL;
    await syncScreenSettings();
    expect(loadBase()?.displayId).toBe(HALL);

    row.id = KITCHEN;
    row.settings = { 'prism-screensaver-timeout': '600' };
    await syncScreenSettings();
    expect(requests[1]!.baseDisplayId).toBe(HALL);
    expect(localStorage.getItem('prism-screensaver-timeout')).toBe('600');
  });

  it('notices another dashboard or switch chosen elsewhere, but not on the first sync (#1282)', async () => {
    row.dashboardId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    expect((await syncScreenSettings()).planChanged).toBe(false);
    expect(loadBase()).toMatchObject({ dashboardId: row.dashboardId, switches: [] });
    row.dashboardId = null;
    expect((await syncScreenSettings()).planChanged).toBe(true);
    expect((await syncScreenSettings()).planChanged).toBe(false);
    row.switches = [{ when: 'bus', dashboardId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }];
    expect((await syncScreenSettings()).planChanged).toBe(true);
    expect(loadBase()?.switches).toEqual(row.switches);
  });

  it('a change made on the screen while a sync is out is kept and sent next round', async () => {
    await syncScreenSettings();
    const respond = global.fetch as jest.Mock;
    const real = respond.getMockImplementation()!;
    respond.mockImplementationOnce(async (url: string, init?: RequestInit) => {
      const res = await real(url, init);
      localStorage.setItem('prism-screensaver-drift', 'off'); // changed while the request was out
      return res;
    });
    const result = await syncScreenSettings();
    expect(result.applied).not.toContain('prism-screensaver-drift');
    expect(localStorage.getItem('prism-screensaver-drift')).toBe('off');
    expect(hasLocalChanges()).toBe(true);
    await syncScreenSettings();
    expect(row.settings['prism-screensaver-drift']).toBe('off');
  });

  it('forgets its base when the screen no longer exists', async () => {
    await syncScreenSettings();
    expect(loadBase()).not.toBeNull();
    status = 404;
    expect(await syncScreenSettings()).toEqual({ applied: [], planChanged: false });
    expect(loadBase()).toBeNull();
  });

  it('resetSyncBase makes the next sync a first one', async () => {
    await syncScreenSettings();
    resetSyncBase();
    await syncScreenSettings();
    expect(requests[1]!.baseDisplayId).toBeNull();
  });
});

// #1340: a laptop editing the screen cannot know the wall's system setting,
// so a named screen keeps Light or Dark, never "follow the system".
describe('light or dark on a named screen', () => {
  const prefersDark = (dark: boolean) => {
    window.matchMedia = ((q: string) => ({ matches: dark && q.includes('dark') })) as unknown as typeof window.matchMedia;
  };
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
    document.documentElement.className = '';
  });

  it('concreteThemeMode: system is what the system says, none is what the screen shows', () => {
    expect(concreteThemeMode('system', true, false)).toBe('dark');
    expect(concreteThemeMode('system', false, true)).toBe('light');
    expect(concreteThemeMode(null, false, true)).toBe('dark');
    expect(concreteThemeMode(null, true, false)).toBe('light');
    expect(concreteThemeMode('light', true, true)).toBeNull();
    expect(concreteThemeMode('dark', false, false)).toBeNull();
  });

  // #1415: light by day, dark at night is kept as it is, never settled into
  // what the screen happens to show at the moment it syncs.
  it('concreteThemeMode: light by day, dark at night is kept, and copied from the household as it is', () => {
    expect(concreteThemeMode('dark-at-night', true, true)).toBeNull();
    expect(concreteThemeMode('dark-at-night', false, false)).toBeNull();
    expect(concreteThemeMode(null, false, true, 'dark-at-night')).toBe('dark-at-night');
    expect(concreteThemeMode(null, false, true, 'dark')).toBe('dark');
  });

  it('a screen on light by day, dark at night sends that, not what it shows now', async () => {
    prefersDark(true);
    document.documentElement.classList.add('dark');
    localStorage.setItem('prism-theme', 'dark-at-night');
    await syncScreenSettings();
    document.documentElement.classList.remove('dark');
    expect(requests[0]!.changes['prism-theme']).toBe('dark-at-night');
    expect(localStorage.getItem('prism-theme')).toBe('dark-at-night');
    expect(hasLocalChanges()).toBe(false);
  });

  it('a screen following the system sends what it resolves to, and keeps it', async () => {
    prefersDark(true);
    localStorage.setItem('prism-theme', 'system');
    await syncScreenSettings();
    expect(requests[0]!.changes['prism-theme']).toBe('dark');
    expect(row.settings['prism-theme']).toBe('dark');
    expect(localStorage.getItem('prism-theme')).toBe('dark');
    expect(hasLocalChanges()).toBe(false);
  });

  it('a screen set to system after naming has a change to send', async () => {
    prefersDark(false);
    localStorage.setItem('prism-theme', 'dark');
    await syncScreenSettings();
    localStorage.setItem('prism-theme', 'system');
    expect(hasLocalChanges()).toBe(true);
    await syncScreenSettings();
    expect(requests[1]!.changes).toEqual({ 'prism-theme': 'light' });
  });

  it('a newly named screen with no value takes what it shows, the household starting value, once', async () => {
    prefersDark(false);
    document.documentElement.classList.add('dark'); // the household starts screens dark
    await syncScreenSettings();
    expect(row.settings['prism-theme']).toBe('dark');
    expect(localStorage.getItem('prism-theme')).toBe('dark');
    // Later it is the screen's own: the household value no longer moves it.
    document.documentElement.classList.remove('dark');
    expect(hasLocalChanges()).toBe(false);
  });
});
