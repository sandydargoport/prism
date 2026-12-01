/**
 * Light or dark for a screen (#1340, #1415).
 *
 *  - light, dark: always that.
 *  - system: what the device's own system prefers. Offered only on a browser
 *    that is not named, since a laptop editing a screen cannot know the wall's
 *    system setting.
 *  - dark-at-night: light by day, dark at night, where night is the screen's
 *    own night from When idle > Advanced > Night is, the same night that
 *    drives the night sky and dimming (#1415). It depends only on the
 *    household location and the screen's own setting, so a laptop can set it
 *    for the wall.
 */
export const DARK_AT_NIGHT = 'dark-at-night';

export const THEME_MODES = ['light', 'dark', 'system', DARK_AT_NIGHT] as const;
export type ThemeMode = (typeof THEME_MODES)[number];

export function isThemeMode(v: unknown): v is ThemeMode {
  return typeof v === 'string' && (THEME_MODES as readonly string[]).includes(v);
}

/**
 * The last night a screen on Light by day, dark at night worked out, as '1'
 * (night) or '0' (day). Per browser, read only by the first-paint script so a
 * reload at night does not flash light before the app has worked night out.
 */
export const NIGHT_HINT_KEY = 'prism-theme-night-hint';

/** What a mode shows: light or dark, given the system's preference and whether it is night now. */
export function resolveThemeMode(
  mode: ThemeMode,
  { systemDark, night }: { systemDark: boolean; night: boolean },
): 'light' | 'dark' {
  if (mode === 'system') return systemDark ? 'dark' : 'light';
  if (mode === DARK_AT_NIGHT) return night ? 'dark' : 'light';
  return mode;
}

let householdDefault: ThemeMode = 'system';

/**
 * The household's "New screens start as", as this page was served it. The
 * ThemeProvider notes it; a screen being named copies Light by day, dark at
 * night from it as it is, since that is not a look the screen shows but a
 * rule it follows (#1415).
 */
export function noteHouseholdDefaultMode(mode: ThemeMode): void {
  householdDefault = mode;
}

export function householdDefaultMode(): ThemeMode {
  return householdDefault;
}
