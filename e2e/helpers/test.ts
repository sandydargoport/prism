import { test as base, type Browser, type BrowserContext } from '@playwright/test';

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

/** Routes the stand-in weather on a context, for every page it opens. */
export async function routeStandInWeather(context: BrowserContext) {
  await context.route('**/api/weather*', (route) => route.fulfill({ json: standInWeather() }));
}

/**
 * A browser nobody set up as a screen shows a card with a set-up code (#1003).
 * Tests stand in for a browser that already put it away; a spec about the card
 * opts in with `test.use({ setUpCard: true })`.
 */
export async function putAwaySetUpCard(context: BrowserContext) {
  await context.addInitScript(() => {
    try { localStorage.setItem('prism:not-a-screen', '1'); } catch { /* about:blank has no storage */ }
  });
}

/**
 * `test` with the stand-in weather on by default. Specs import `test` and
 * `expect` from here, not from '@playwright/test'. The route sits on the
 * browser context, so a spec's own `page.route('**\/api/weather*')` still wins
 * (page routes are tried first). A spec that needs the real service opts in
 * with `test.use({ liveWeather: true })`. Contexts a spec makes itself with
 * `browser.newContext()` get the stand-in too: `standInForNewContexts` wraps
 * `newContext` for the length of each test.
 */
export const test = base.extend<{ liveWeather: boolean; setUpCard: boolean; standInForNewContexts: void }>({
  liveWeather: [false, { option: true }],
  setUpCard: [false, { option: true }],
  context: async ({ context, liveWeather, setUpCard }, provide) => {
    if (!setUpCard) await putAwaySetUpCard(context);
    if (!liveWeather) await routeStandInWeather(context);
    await provide(context);
  },
  standInForNewContexts: [async ({ browser, liveWeather, setUpCard }, provide) => {
    const original = browser.newContext;
    browser.newContext = async (...args: Parameters<Browser['newContext']>) => {
      const context = await original.apply(browser, args);
      if (!liveWeather) await routeStandInWeather(context);
      if (!setUpCard) await putAwaySetUpCard(context);
      return context;
    };
    try {
      await provide();
    } finally {
      browser.newContext = original;
    }
  }, { auto: true }],
});
