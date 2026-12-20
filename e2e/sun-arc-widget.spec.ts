import { test, expect, type Page } from './helpers/test';
import { getSeededParentId } from './helpers/auth';

/**
 * The sun arc as a dashboard widget (#995): on a dashboard of its own, the
 * arc's path and the sun are drawn inside the widget's box, measured.
 */
const HAS_TEST_DB = process.env.E2E_HAS_TEST_DB === '1';

async function sunArcLayout(page: Page) {
  await page.setViewportSize({ width: 1920, height: 1080 });
  expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: process.env.E2E_PIN || '1234' } })).ok()).toBe(true);
  const day = new Date();
  const at = (h: number) => { const d = new Date(day); d.setHours(h, 0, 0, 0); return d.toISOString(); };
  await page.route('**/api/weather*', (route) => route.fulfill({ json: {
    location: 'Springfield',
    current: { temperature: 70, feelsLike: 70, condition: 'sunny', humidity: 40, windSpeed: 5, description: 'Sunny' },
    forecast: [{ date: day.toISOString(), dayName: 'Today', high: 75, low: 55, condition: 'sunny' }],
    hourly: [], units: { temperature: 'F', windSpeed: 'mph', precipitation: 'in' },
    lastUpdated: day.toISOString(), sunrise: at(6), sunset: at(18),
  } }));
  const layout = await (await page.request.post('/api/layouts', { data: { name: `Sun arc ${Date.now()}`, widgets: [{ i: 'sunArc', x: 0, y: 0, w: 24, h: 10 }] } })).json();
  await page.goto(`/d/${layout.slug}`);
  return () => page.request.delete(`/api/layouts/${layout.id}`);
}

test.describe('the sun arc widget', () => {
  test.skip(!HAS_TEST_DB, 'needs the seeded test database');
  test.setTimeout(90_000);

  test('draws the arc and the sun inside the widget box', async ({ page }) => {
    const cleanup = await sunArcLayout(page);
    try {
      const widget = page.locator('.widget-cell[data-widget="sunArc"]');
      await expect(widget).toBeVisible({ timeout: 60_000 });
      await expect(widget.locator('[data-arc-sun]').first()).toBeAttached({ timeout: 30_000 });

      const m = await widget.evaluate((w) => {
        const r = (e: Element | null) => {
          if (!e) return null;
          const b = e.getBoundingClientRect();
          return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height };
        };
        return {
          box: r(w),
          path: r(w.querySelector('[data-arc-path]')),
          sun: r(w.querySelector('[data-arc-sun]')),
        };
      });
      const { box, path, sun } = m;
      expect(box).not.toBeNull();
      expect(path).not.toBeNull();
      expect(sun).not.toBeNull();
      // The arc has a real size: wider than half the box, and not flat.
      expect(path!.width).toBeGreaterThan(box!.width * 0.5);
      expect(path!.height).toBeGreaterThan(4);
      // The arc and the sun sit inside the widget's box (1px for rounding).
      for (const r of [path!, sun!]) {
        expect(r.left).toBeGreaterThanOrEqual(box!.left - 1);
        expect(r.right).toBeLessThanOrEqual(box!.right + 1);
        expect(r.top).toBeGreaterThanOrEqual(box!.top - 1);
        expect(r.bottom).toBeLessThanOrEqual(box!.bottom + 1);
      }
    } finally { await cleanup(); }
  });
});
