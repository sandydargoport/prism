/**
 * The drawn idle backgrounds and Shuffle (#1113).
 */
import {
  canvasLook, DEFAULT_SHUFFLE, gradientAt, particleCount, particleScale, partOfDay, pickShuffle, seasonAt, seasonParticles, weatherSky,
} from '../ambient';
import { DEFAULT_SCREEN_DAY, parseScreenDay, serializeScreenDay, shufflePool, withBackground } from '../screenDay';

describe('pickShuffle', () => {
  it('never shows the same background twice running', () => {
    const pool = ['weather', 'gradient'] as const;
    let last = pickShuffle(pool, null, () => 0);
    for (let i = 0; i < 20; i++) {
      const next = pickShuffle(pool, last, Math.random);
      expect(next).not.toBe(last);
      last = next;
    }
  });

  it('shows the one background a list of one holds, every time', () => {
    expect(pickShuffle(['sky'], 'sky', () => 0.9)).toBe('sky');
  });

  it('falls back to the drawn backgrounds for an empty list, and skips what cannot shuffle', () => {
    expect(DEFAULT_SHUFFLE).toContain(pickShuffle([], null, () => 0.5));
    expect(pickShuffle(['dashboard', 'off', 'photos'], null, () => 0.99)).toBe('photos');
  });
});

describe('the weather sky', () => {
  it('rains under rain, snows under snow, and flickers in a storm', () => {
    expect(weatherSky('rainy', 'day')).toMatchObject({ falling: 'rain', lightning: false, clouds: 7 });
    expect(weatherSky('snowy', 'night')).toMatchObject({ falling: 'snow' });
    expect(weatherSky('stormy', 'day')).toMatchObject({ falling: 'rain', lightning: true });
    expect(weatherSky('sunny', 'day')).toMatchObject({ falling: null, clouds: 0 });
  });

  it('is coloured by the time of day from sunrise and sunset', () => {
    const rise = new Date('2027-06-01T10:30:00Z');
    const set = new Date('2027-06-02T01:30:00Z');
    expect(partOfDay(new Date('2027-06-01T10:45:00Z'), rise, set)).toBe('dawn');
    expect(partOfDay(new Date('2027-06-01T18:00:00Z'), rise, set)).toBe('day');
    expect(partOfDay(new Date('2027-06-02T01:00:00Z'), rise, set)).toBe('dusk');
    expect(partOfDay(new Date('2027-06-02T05:00:00Z'), rise, set)).toBe('night');
    expect(weatherSky('sunny', 'night').top).not.toBe(weatherSky('sunny', 'day').top);
    // Sunrise and sunset from another day still give the time of day.
    expect(partOfDay(new Date('2027-06-05T18:00:00Z'), rise, set)).toBe('day');
  });
});

it('slow colours change through the day', () => {
  const at = (h: number) => gradientAt(new Date(2027, 0, 1, h));
  expect(at(12)).not.toEqual(at(23));
  expect(at(6)).not.toEqual(at(12));
  expect(at(0)).toEqual(gradientAt(new Date(2027, 0, 1, 0)));
});

it('the season turns round south of the equator, with fireflies on summer nights', () => {
  const july = new Date(2027, 6, 10);
  expect(seasonAt(july, 41)).toBe('summer');
  expect(seasonAt(july, -33)).toBe('winter');
  expect(seasonParticles('summer', true).particle).toBe('fireflies');
  expect(seasonParticles('autumn', false).particle).toBe('leaves');
  expect(seasonParticles('winter', false).particle).toBe('snow');
});

it('draws fewer particles on a lighter screen and none at minimal', () => {
  expect(particleCount('snow', 'full')).toBeGreaterThan(particleCount('snow', 'reduced'));
  expect(particleCount('snow', 'minimal')).toBe(0);
});

it('draws particles larger on a larger screen, whichever way it hangs', () => {
  expect(particleScale(390, 844)).toBe(1);
  expect(particleScale(1920, 1080)).toBe(2);
  expect(particleScale(1080, 1920)).toBe(2);
  expect(particleScale(3840, 2160)).toBe(4);
});

describe("the screen's Shuffle lists", () => {
  it('are kept through a save and a change of looks', () => {
    const day = { ...DEFAULT_SCREEN_DAY, day: 'shuffle' as const, shuffle: { day: ['sky' as const, 'gradient' as const] } };
    const back = parseScreenDay(serializeScreenDay(day))!;
    expect(back.shuffle).toEqual({ day: ['sky', 'gradient'] });
    expect(shufflePool(back, false)).toEqual(['sky', 'gradient']);
    // No night list: the default.
    expect(shufflePool(back, true)).toEqual(DEFAULT_SHUFFLE);
    expect(withBackground(back, { source: 'weather' }).shuffle).toEqual({ day: ['sky', 'gradient'] });
  });

  it('the editor canvas shows the first of the list for Shuffle', () => {
    expect(canvasLook('shuffle', ['seasons', 'sky'])).toBe('seasons');
    expect(canvasLook('dashboard', [])).toBe('photos');
  });
});
