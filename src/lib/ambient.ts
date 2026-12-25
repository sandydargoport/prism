/**
 * The drawn idle backgrounds (#1113): a sky for the weather, slow colour
 * fields, and the season's particles; and Shuffle, which picks one of
 * several each time the screen goes idle.
 *
 * Everything here is pure, so what a screen draws at a moment can be tested
 * without a canvas.
 */
import type { IdleSource } from './idleBackground';

/** What Shuffle can pick from: every background that is a picture, not the dashboard or black. */
export const SHUFFLE_POOL = ['photos', 'sky', 'weather', 'gradient', 'seasons'] as const satisfies readonly IdleSource[];
export type ShuffleSource = (typeof SHUFFLE_POOL)[number];

/** What a new Shuffle holds: the drawn backgrounds, which need nothing set up. */
export const DEFAULT_SHUFFLE: ShuffleSource[] = ['weather', 'gradient', 'seasons'];

export function isShuffleSource(s: string): s is ShuffleSource {
  return (SHUFFLE_POOL as readonly string[]).includes(s);
}

/**
 * The background Shuffle shows this time: one of `pool` at random, never
 * `last` when there is another to pick. An empty pool falls back to the
 * default one.
 */
export function pickShuffle(pool: readonly IdleSource[], last: IdleSource | null, rand: () => number = Math.random): ShuffleSource {
  const usable = pool.filter(isShuffleSource);
  const from = usable.length ? usable : DEFAULT_SHUFFLE;
  const fresh = from.length > 1 && last ? from.filter((s) => s !== last) : from;
  return fresh[Math.min(fresh.length - 1, Math.floor(rand() * fresh.length))]!;
}

export type Condition = 'sunny' | 'partly-cloudy' | 'cloudy' | 'rainy' | 'snowy' | 'stormy';
export type Particle = 'rain' | 'snow' | 'fireflies' | 'leaves' | 'blossom';

export type WeatherSky = {
  /** Top and bottom of the sky. */
  top: string;
  bottom: string;
  /** How many clouds drift across it. */
  clouds: number;
  /** What falls, if anything. */
  falling: Particle | null;
  /** Whether lightning flickers now and then. */
  lightning: boolean;
};

/** Where the day is, from sunrise and sunset: night, the hour either side of them, or day. */
export function partOfDay(now: Date, sunrise?: Date, sunset?: Date): 'night' | 'dawn' | 'day' | 'dusk' {
  const HOUR = 3_600_000;
  if (!sunrise || !sunset) {
    const h = now.getHours();
    return h < 6 || h >= 21 ? 'night' : h < 8 ? 'dawn' : h >= 18 ? 'dusk' : 'day';
  }
  // By time of day only: the weather's sunrise and sunset may be another
  // day's, as they are until it refreshes after midnight.
  const ofDay = (d: Date) => (d.getHours() * 60 + d.getMinutes()) * 60_000;
  const t = ofDay(now);
  const rise = ofDay(sunrise);
  const set = ofDay(sunset);
  const near = (a: number, b: number) => Math.min(Math.abs(a - b), 86_400_000 - Math.abs(a - b)) < HOUR;
  if (near(t, rise)) return 'dawn';
  if (near(t, set)) return 'dusk';
  // In a zone far from the sun's, the day can run over midnight.
  const day = rise < set ? t > rise && t < set : t > rise || t < set;
  return day ? 'day' : 'night';
}

const SKY: Record<'night' | 'dawn' | 'day' | 'dusk', [string, string]> = {
  day: ['#3d7fd1', '#a9d2f5'],
  dawn: ['#56679e', '#f3b48c'],
  dusk: ['#3a3f78', '#e98a6b'],
  night: ['#060b1d', '#1b2547'],
};
const GREY: Record<'night' | 'dawn' | 'day' | 'dusk', [string, string]> = {
  day: ['#6d7c8c', '#b9c3cc'],
  dawn: ['#5d6170', '#b6a49a'],
  dusk: ['#45485a', '#8e7f80'],
  night: ['#0b0e16', '#24282f'],
};

/** The sky for the weather now: colours by the time of day, greyed under cloud, and what falls. */
export function weatherSky(condition: Condition | undefined, part: ReturnType<typeof partOfDay>): WeatherSky {
  const c = condition ?? 'sunny';
  const overcast = c === 'cloudy' || c === 'rainy' || c === 'snowy' || c === 'stormy';
  const [top, bottom] = (overcast ? GREY : SKY)[part];
  return {
    top,
    bottom,
    clouds: c === 'sunny' ? 0 : c === 'partly-cloudy' ? 3 : 7,
    falling: c === 'rainy' || c === 'stormy' ? 'rain' : c === 'snowy' ? 'snow' : null,
    lightning: c === 'stormy',
  };
}

/**
 * The two colours the colour field drifts between at an hour: warm at
 * sunrise and dusk, light by day, deep blue at night.
 */
export function gradientAt(now: Date): [string, string] {
  const h = now.getHours() + now.getMinutes() / 60;
  // Hue stops through the day; between two stops the hue is mixed.
  const stops: [number, number, number, number][] = [
    // hour, hue, saturation, lightness of the first colour; the second is 40° on.
    [0, 230, 45, 14],
    [6, 20, 60, 45],
    [9, 195, 50, 55],
    [15, 170, 45, 50],
    [19, 15, 65, 45],
    [21, 260, 40, 22],
    [24, 230, 45, 14],
  ];
  let i = 0;
  while (i < stops.length - 2 && h >= stops[i + 1]![0]) i++;
  const [h0, hue0, s0, l0] = stops[i]!;
  const [h1, hue1, s1, l1] = stops[i + 1]!;
  const f = (h - h0) / (h1 - h0);
  // Mix hues the short way round.
  const d = ((hue1 - hue0 + 540) % 360) - 180;
  const hue = Math.round((hue0 + d * f + 360) % 360);
  const sat = Math.round(s0 + (s1 - s0) * f);
  const light = Math.round(l0 + (l1 - l0) * f);
  return [`hsl(${hue} ${sat}% ${light}%)`, `hsl(${(hue + 40) % 360} ${sat}% ${Math.max(8, light - 12)}%)`];
}

export type Season = 'winter' | 'spring' | 'summer' | 'autumn';

/** The season at `now` by month, turned round south of the equator. */
export function seasonAt(now: Date, lat: number): Season {
  const m = now.getMonth();
  const north: Season = m <= 1 || m === 11 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'autumn';
  if (lat >= 0) return north;
  return ({ winter: 'summer', spring: 'autumn', summer: 'winter', autumn: 'spring' } as const)[north];
}

/** What drifts across the season's background: snow in winter, blossom in spring, fireflies on summer nights, leaves in autumn. */
export function seasonParticles(season: Season, night: boolean): { particle: Particle; top: string; bottom: string } {
  switch (season) {
    case 'winter': return { particle: 'snow', top: night ? '#0b1426' : '#7f95ad', bottom: night ? '#26344d' : '#dfe8f0' };
    case 'spring': return { particle: 'blossom', top: night ? '#151b33' : '#9cc7e6', bottom: night ? '#2c2a45' : '#f4dce4' };
    case 'summer': return night
      ? { particle: 'fireflies', top: '#050d14', bottom: '#12261d' }
      : { particle: 'fireflies', top: '#4f9ad6', bottom: '#d8ecc4' };
    case 'autumn': return { particle: 'leaves', top: night ? '#140f1c' : '#c98a52', bottom: night ? '#33221a' : '#f1d6a8' };
  }
}

/** How many particles to draw: fewer on a screen that runs lighter, none at minimal. */
export function particleCount(kind: Particle, level: 'full' | 'reduced' | 'minimal'): number {
  if (level === 'minimal') return 0;
  const full = kind === 'rain' ? 120 : kind === 'fireflies' ? 40 : 60;
  return level === 'reduced' ? Math.round(full / 3) : full;
}

/**
 * How much larger to draw the particles than on a phone. A snowflake of 3 to
 * 8 pixels suits a phone and is a speck on a wall, so it grows with the
 * screen's short side: twice the size on a 1080p screen.
 */
export function particleScale(width: number, height: number): number {
  return Math.min(4, Math.max(1, Math.min(width, height) / 540));
}

/**
 * What the editor's canvas draws behind the photo frame's widgets for a look
 * (#1348): Shuffle shows the first of its list, and a look with no picture
 * of its own (the dashboard, black) shows photos, as before.
 */
export function canvasLook(look: IdleSource, pool: readonly ShuffleSource[]): 'photos' | 'sky' | 'weather' | 'gradient' | 'seasons' {
  const l = look === 'shuffle' ? pool[0] ?? DEFAULT_SHUFFLE[0]! : look;
  return isShuffleSource(l) ? l : 'photos';
}
