import { test as base } from '@playwright/test';

export * from '@playwright/test';

/**
 * The weather a browser test sees unless it asks for the live service (#1534).
 * A fictional town on a mild day. Specs that reached the real weather service
 * failed CI whenever it had an outage or hit its daily limit.
 */
export function standInWeather(now = new Date()) {
  const at = (h: number) => { const d = new Date(now); d.setHours(h, 0, 0, 0); return d.toISOString(); };
  return {
    location: 'Springfield',
    current: { temperature: 70, feelsLike: 70, condition: 'sunny', humidity: 40, windSpeed: 5, description: 'Sunny' },
    forecast: [{ date: now.toISOString(), dayName: 'Today', high: 75, low: 55, condition: 'sunny' }],
    hourly: [],
    units: { temperature: 'F', windSpeed: 'mph', precipitation: 'in' },
    lastUpdated: now.toISOString(),
    sunrise: at(6),
    sunset: at(18),
  };
}

/**
 * `test` with the stand-in weather on by default. Specs import `test` and
 * `expect` from here, not from '@playwright/test'. The route sits on the
 * browser context, so a spec's own `page.route('**\/api/weather*')` still wins
 * (page routes are tried first). A spec that needs the real service opts in
 * with `test.use({ liveWeather: true })`. Pages in a context a spec makes
 * itself (`browser.newContext()`) do not get it.
 */
export const test = base.extend<{ liveWeather: boolean }>({
  liveWeather: [false, { option: true }],
  context: async ({ context, liveWeather }, provide) => {
    if (!liveWeather) {
      await context.route('**/api/weather*', (route) => route.fulfill({ json: standInWeather() }));
    }
    await provide(context);
  },
});
