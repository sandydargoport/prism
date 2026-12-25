/**
 * The screenshot run draws one fixed moment (PRISM_SEED_NOW, a June afternoon
 * in Chicago). Everything the shots show has to agree with it: the server's
 * "now", the weather, and the demo bus.
 */
import { freezeWeather } from '../../../scripts/frozen-weather';
import { afternoonTripEvents } from '../db/seedBusTrip';
import { serverNow } from '../utils/serverNow';
import { SCREENSHOTS } from '../../../scripts/screenshot-specs';

const MOMENT = '2026-06-17T21:10:00Z'; // 4:10 PM CDT, a Wednesday

describe('the server\'s "now" for the fixed moment', () => {
  const saved = { now: process.env.PRISM_SCREENSHOT_NOW, db: process.env.E2E_HAS_TEST_DB };
  afterEach(() => {
    process.env.PRISM_SCREENSHOT_NOW = saved.now;
    process.env.E2E_HAS_TEST_DB = saved.db;
    if (saved.now === undefined) delete process.env.PRISM_SCREENSHOT_NOW;
    if (saved.db === undefined) delete process.env.E2E_HAS_TEST_DB;
  });

  it('is the fixed moment on a test database', () => {
    process.env.PRISM_SCREENSHOT_NOW = MOMENT;
    process.env.E2E_HAS_TEST_DB = '1';
    expect(serverNow().toISOString()).toBe('2026-06-17T21:10:00.000Z');
  });

  it('is the real clock anywhere else, even with the variable set', () => {
    process.env.PRISM_SCREENSHOT_NOW = MOMENT;
    delete process.env.E2E_HAS_TEST_DB;
    expect(Math.abs(serverNow().getTime() - Date.now())).toBeLessThan(1000);
  });

  it('is the real clock when the variable is unset or not a date', () => {
    process.env.E2E_HAS_TEST_DB = '1';
    delete process.env.PRISM_SCREENSHOT_NOW;
    expect(Math.abs(serverNow().getTime() - Date.now())).toBeLessThan(1000);
    process.env.PRISM_SCREENSHOT_NOW = 'soon';
    expect(Math.abs(serverNow().getTime() - Date.now())).toBeLessThan(1000);
  });
});

describe('weather drawn for the fixed moment', () => {
  // A live response from a November day, the shape /api/weather returns.
  const live = {
    location: 'Springfield',
    lat: 41.88,
    lon: -87.63,
    units: { temperature: 'F', windSpeed: 'mph', precipitation: 'in' },
    current: { temperature: 48, feelsLike: 44, condition: 'cloudy', humidity: 80, windSpeed: 11, description: 'Overcast' },
    hourly: [{ time: '2026-11-04T04:00:00Z', condition: 'rainy', temp: 46 }],
    forecast: [{ date: '2026-11-04T00:00:00Z', dayName: 'Wed', high: 50, low: 40, condition: 'cloudy' }],
    sunrise: '2026-11-04T12:25:00Z',
    sunset: '2026-11-04T22:42:00Z',
    moonPhaseName: 'Waxing Gibbous',
    lastUpdated: '2026-11-04T20:00:00Z',
  };

  it('starts the hourly strip at the fixed hour, not the live one', () => {
    const w = freezeWeather(live, MOMENT) as { hourly: Array<{ time: string }> };
    expect(w.hourly[0]!.time).toBe('2026-06-17T21:00:00.000Z');
    expect(w.hourly).toHaveLength(24);
  });

  it('gives June sunrise and sunset in Chicago', () => {
    const w = freezeWeather(live, MOMENT) as { sunrise: string; sunset: string };
    const local = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', minute: '2-digit' });
    expect(local(w.sunrise)).toMatch(/^5:1\d AM$/);
    expect(local(w.sunset)).toMatch(/^8:[23]\d PM$/);
  });

  it('starts the daily forecast on the fixed day', () => {
    const w = freezeWeather(live, MOMENT) as { forecast: Array<{ date: string; dayName: string }> };
    expect(w.forecast[0]!.date).toBe('2026-06-17T00:00:00.000Z');
    expect(w.forecast[0]!.dayName).toBe('Wed');
  });

  it('works the moon out for the fixed day, and keeps the place and units', () => {
    const w = freezeWeather({ ...live, timezone: 'America/Chicago' }, MOMENT) as { moonPhaseName: string; moonrise: string; location: string; units: unknown };
    // 17 June 2026 is two days after a new moon.
    expect(w.moonPhaseName).toBe('Waxing Crescent');
    expect(w.moonrise.startsWith('2026-06-17')).toBe(true);
    expect(w.location).toBe('Springfield');
    expect(w.units).toEqual(live.units);
  });

  it('converts to Celsius when the household uses it', () => {
    const w = freezeWeather({ ...live, units: { temperature: 'C' } }, MOMENT) as { current: { temperature: number } };
    expect(w.current.temperature).toBe(24);
  });
});

describe('the demo bus on the fixed afternoon', () => {
  // The seed works on the local clock, so build local times: 4:10 PM on
  // Wednesday 17 June in whatever zone the tests run in.
  const at = (day: number, hour: number, minute: number) => new Date(2026, 5, day, hour, minute);

  it('has reached its stop by 4:10 PM, so the card is not overdue', () => {
    const now = at(17, 16, 10);
    const events = afternoonTripEvents(now);
    expect(events.length).toBeGreaterThan(0);
    const last = events[events.length - 1]!;
    expect(last.eventType).toBe('arrived_at_stop');
    expect(last.eventTime.getTime()).toBeLessThan(now.getTime());
    expect(events.every((e) => e.tripDate === '2026-06-17')).toBe(true);
  });

  it('logs nothing before the trip ends, so a morning seed is unchanged', () => {
    expect(afternoonTripEvents(at(17, 9, 30))).toEqual([]);
    expect(afternoonTripEvents(at(17, 15, 30))).toEqual([]);
  });

  it('logs nothing at the weekend', () => {
    expect(afternoonTripEvents(at(20, 16, 10))).toEqual([]); // Saturday
  });
});

describe('the screenshot run uses all of the above', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require('node:fs') as typeof import('node:fs');
  const read = (p: string) => fs.readFileSync(require.resolve(`../../../${p}`), 'utf8');

  it('starts the screenshot server at the fixed moment', () => {
    expect(read('.github/workflows/refresh-screenshots.yml')).toMatch(/PRISM_SCREENSHOT_NOW="\$PRISM_SEED_NOW" npm run dev/);
  });

  it('has birthdays and the bus count from the server\'s "now"', () => {
    expect(read('src/app/api/birthdays/route.ts')).toMatch(/todayKey\(.*serverNow\(\)\)/);
    expect(read('src/lib/services/bus-arrival-predictor.ts')).toMatch(/const now = serverNow\(\);/);
  });

  it('counts points and goals in the fixed week, so the shots do not show empty bars', () => {
    expect(read('src/app/api/points/route.ts')).toMatch(/currentPeriodStarts\(serverNow\(\)/);
    expect(read('src/app/api/goals/route.ts')).toMatch(/const now = serverNow\(\);/);
    // A chore ticked while recording has to land in that week too.
    expect(read('src/lib/services/choreCompletion.ts')).toMatch(/const now = serverNow\(\);/);
  });

  it('draws the fixed moment\'s weather', () => {
    expect(read('scripts/capture-screenshots.ts')).toMatch(/route\('\*\*\/api\/weather\*\*'[\s\S]*freezeWeather\(/);
  });

  it('dates every message from the seed\'s "now", so none is "in 6 months"', () => {
    const block = /insert\(schema\.familyMessages\)\.values\(\[([\s\S]*?)\n {2}\]\)/.exec(read('src/lib/db/seed.ts'))![1]!;
    const messages = block.split('\n').filter((line) => line.includes('message:'));
    expect(messages.length).toBeGreaterThan(0);
    for (const line of messages) expect(line).toMatch(/createdAt: hoursAgo\(\d+\)/);
    expect(read('src/lib/db/seed.ts')).toMatch(/hoursAgo = \(n: number\) => new Date\(NOW\.getTime\(\) - /);
  });

  it('hides the empty night hours, as a new install does', () => {
    expect(read('scripts/capture-screenshots.ts')).toMatch(/key: HIDDEN_HOURS_SETTING_KEY, value: NEW_INSTALL_HIDDEN_HOURS/);
    expect(read('scripts/capture-screenshots.ts')).toMatch(/await hideEmptyHours\(/);
  });

  it('seeds today\'s afternoon trip', () => {
    expect(read('src/lib/db/seed.ts')).toMatch(/afternoonTripEvents\(NOW\)/);
  });
});

describe('dashboard screenshots without the side rail and top bar', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require('node:fs') as typeof import('node:fs');
  const script = fs.readFileSync(require.resolve('../../../scripts/capture-screenshots.ts'), 'utf8');

  it('asks for the auto-hidden chrome on every wall and tablet dashboard', () => {
    const walls = SCREENSHOTS.filter((s) => s.url === '/' && (s.device === 'wall' || s.device === 'tablet'));
    expect(walls.length).toBeGreaterThan(0);
    for (const s of walls) expect([s.name, s.idleChrome]).toEqual([s.name, true]);
  });

  it('turns auto-hide on for the screen, and waits until the rail is gone', () => {
    expect(script).toMatch(/localStorage\.setItem\('prism:auto-hide-ui', 'true'\)/);
    // Measured on screen: the rail off the left edge, the top bar collapsed.
    expect(script).toMatch(/querySelector\('aside'\)\?\.getBoundingClientRect\(\)/);
    expect(script).toMatch(/rail\.right <= 1\) && \(!bar \|\| bar\.height <= 1\)/);
  });
});

describe('the staged dashboards idle as a new install does', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require('node:fs') as typeof import('node:fs');
  const script = fs.readFileSync(require.resolve('../../../scripts/capture-screenshots.ts'), 'utf8');

  it("sets the screen's day, not the dashboard's old idle background, which nothing reads", () => {
    expect(script).toMatch(/setSetting\(HOUSEHOLD_DAY_SETTING, DEFAULT_SCREEN_DAY\)/);
    expect(script).not.toMatch(/idleBackground/);
  });

  it('fails when the photo frame opens instead, or a calendar group is listed twice', () => {
    expect(script).toMatch(/locator\('\[data-screensaver\]'\)\.count\(\)/);
    expect(script).toMatch(/await checkCalendarGroups\(/);
  });
});
