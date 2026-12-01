import { test, expect, type Page } from '@playwright/test';
import { getSeededParentId } from './helpers/auth';

/**
 * The live bus map on a phone (#1416). While a trip is live, the Bus Tracker
 * card of a grid dashboard shows a small map with the bus on it under its
 * summary line, and a tap on the card (or the tile) opens the full map in a
 * sheet. The bus feed and the map style are served by the test: the trip is
 * fictional, and the map draws a plain background, so it needs no network.
 *
 * Its own file: no other browser spec renders the bus widget.
 */
const HAS_TEST_DB = process.env.E2E_HAS_TEST_DB === '1';
const PIN = process.env.E2E_PIN || '1234';

// MapLibre needs WebGL; the headless shell has it through SwiftShader.
test.use({ launchOptions: { args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });

/** A made-up trip somewhere on open prairie, with the bus moving now. */
function liveResponse() {
  const now = Date.now();
  const iso = (ms: number) => new Date(now + ms).toISOString();
  const fixes = [0, 1, 2, 3, 4].map((i) => ({
    id: `fix-${i}`,
    ts: iso((i - 4) * 10_000),
    lat: 40 + i * 0.0006,
    lng: -100 + i * 0.0004,
    heading: 30,
    speed: 8,
    moving: true,
    doorOpen: false,
  }));
  return {
    serverTime: iso(0),
    cursor: null,
    speedUnit: 'mph',
    mapStyle: 'simple',
    camera: 'route',
    provider: true,
    tracks: [{
      id: 'track-e2e',
      routeId: 'route-e2e',
      routeLabel: 'Morning bus',
      direction: 'AM',
      label: null,
      status: 'in_progress',
      vehicle: null,
      driverLabel: null,
      progress: { lastVisitedStop: 2, totalStops: 6 },
      plannedStart: iso(-15 * 60_000),
      plannedEnd: iso(20 * 60_000),
      lastFixAt: fixes[fixes.length - 1]!.ts,
      riderStopKey: 'stop-home',
      shiftMs: 120_000,
      shiftMeasured: true,
      typicalLateMs: null,
      stops: [
        { key: 'stop-home', name: 'Maple Street', order: 1, kind: 'stop', lat: 40.006, lng: -99.996, plannedAt: iso(4 * 60_000), arrivedAt: null, departedAt: null, projectedAt: iso(6 * 60_000), passed: false },
        { key: 'stop-school', name: 'School', order: 2, kind: 'school', lat: 40.012, lng: -99.99, plannedAt: iso(15 * 60_000), arrivedAt: null, departedAt: null, projectedAt: iso(17 * 60_000), passed: false },
      ],
      fixes,
      usualPath: null,
    }],
  };
}

async function serveLiveTrip(page: Page) {
  await page.route('**/api/bus-tracking/status', (route) => route.fulfill({ json: {
    connected: true,
    routes: [{
      id: 'route-e2e', label: 'Morning bus', studentName: 'Sam', direction: 'AM', scheduledTime: '07:30',
      activeDays: [0, 1, 2, 3, 4, 5, 6], checkpoints: [], stopName: 'Maple Street', schoolName: 'School',
      prediction: { status: 'no_data', etaMinutes: null, etaRangeLow: null, etaRangeHigh: null, lastCheckpointIndex: -1, lastCheckpointName: null, minutesSinceLastCheckpoint: null },
    }],
  } }));
  await page.route('**/api/bus-tracking/live*', (route) => route.fulfill({ json: liveResponse() }));
  // A background-only style: the map lays out and the marker is placed without tiles.
  await page.route('https://tiles.openfreemap.org/**', (route) => {
    if (!/\/styles\//.test(route.request().url())) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ json: {
      version: 8,
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: {},
      layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e5e7eb' } }],
    } });
  });
}

type Box = { left: number; top: number; right: number; bottom: number; width: number; height: number };

/** The map and the bus marker inside `scope`, as drawn. */
async function measure(page: Page, scope: string) {
  return page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const box = (e: Element | null | undefined): Box | null => {
      if (!e) return null;
      const r = e.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const canvas = root?.querySelector('.maplibregl-canvas');
    // The beacon's dot: the marker element is a 56px box with the dot centred in it.
    const marker = root?.querySelector('.maplibregl-marker[aria-label="Bus"]');
    return { map: box(canvas), marker: box(marker), markerOpacity: marker ? getComputedStyle(marker).opacity : null };
  }, scope);
}

function inside(inner: Box, outer: Box) {
  const cx = (inner.left + inner.right) / 2;
  const cy = (inner.top + inner.bottom) / 2;
  return cx >= outer.left && cx <= outer.right && cy >= outer.top && cy <= outer.bottom;
}

test.describe('the live bus map on a phone (#1416)', () => {
  test.skip(!HAS_TEST_DB, 'needs the seeded test database');
  test.setTimeout(150_000);

  test('the Grid bus card shows the bus on a small map, and a tap opens the full map in a sheet', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    await page.addInitScript(() => localStorage.setItem('prism-mobile-layout', 'rows'));
    await serveLiveTrip(page);
    await page.goto('/');
    await expect(page.locator('[data-mobile-cards]')).toBeVisible({ timeout: 90_000 });

    // The card: the summary line, then the map under it, with the bus on it.
    const card = page.locator('[data-mobile-cards] button', { has: page.locator('[data-bus-mini-map]') });
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByText('Morning bus')).toBeVisible();
    await expect(card.locator('.maplibregl-marker[aria-label="Bus"]')).toHaveCount(1, { timeout: 30_000 });
    const summary = (await card.getByText(/Maple Street/).boundingBox())!;
    const cardBox = (await card.boundingBox())!;
    await expect.poll(async () => (await measure(page, '[data-bus-mini-map]')).map?.height ?? 0, { timeout: 30_000 }).toBeGreaterThan(100);
    const small = await measure(page, '[data-bus-mini-map]');
    expect(small.map!.top, 'the map sits under the summary line').toBeGreaterThanOrEqual(summary.y + summary.height - 1);
    expect(small.map!.width, 'the map runs the card\'s width').toBeGreaterThan(cardBox.width - 40);
    expect(small.map!.left).toBeGreaterThanOrEqual(cardBox.x);
    expect(small.map!.right).toBeLessThanOrEqual(cardBox.x + cardBox.width);
    expect(small.map!.bottom, 'inside the card').toBeLessThanOrEqual(cardBox.y + cardBox.height);
    expect(small.markerOpacity, 'the bus is drawn as live').toBe('1');
    await expect.poll(async () => {
      const m = await measure(page, '[data-bus-mini-map]');
      return !!(m.marker && m.map && inside(m.marker, m.map));
    }, { message: 'the bus is on the small map', timeout: 30_000 }).toBe(true);
    // No zoom buttons on the small map: a tap is for the card.
    await expect(card.locator('.maplibregl-ctrl-zoom-in')).toHaveCount(0);

    // A tap opens the full map in a sheet, with room to lay out.
    await card.click();
    const sheet = page.locator('[data-bus-sheet]');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.maplibregl-marker[aria-label="Bus"]')).toHaveCount(1, { timeout: 30_000 });
    await expect.poll(async () => (await measure(page, '[data-bus-sheet]')).map?.height ?? 0, { timeout: 30_000 }).toBeGreaterThan(400);
    const full = await measure(page, '[data-bus-sheet]');
    const sheetBox = (await sheet.boundingBox())!;
    expect(full.map!.width, 'the map fills the sheet\'s width').toBeGreaterThan(sheetBox.width - 48);
    expect(full.map!.height, 'and most of its height').toBeGreaterThan(sheetBox.height * 0.75);
    expect(full.map!.bottom).toBeLessThanOrEqual(sheetBox.y + sheetBox.height);
    await expect.poll(async () => {
      const m = await measure(page, '[data-bus-sheet]');
      return !!(m.marker && m.map && inside(m.marker, m.map));
    }, { message: 'the bus is on the full map', timeout: 30_000 }).toBe(true);
    // The full map keeps its zoom buttons and the card with the arrival time.
    await expect(sheet.locator('.maplibregl-ctrl-zoom-in')).toBeVisible();
    await expect(sheet.getByText('Maple Street')).toBeVisible();
    if (process.env.E2E_SHOTS) {
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/bus-sheet.png` });
      await page.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      await card.scrollIntoViewIfNeeded();
      await page.screenshot({ path: `${process.env.E2E_SHOTS}/bus-card.png` });
    }
  });

  test('the Grid bus tile opens the full map in a sheet', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    await page.addInitScript(() => localStorage.setItem('prism-mobile-layout', 'tiles'));
    await serveLiveTrip(page);
    await page.goto('/');
    await expect(page.locator('[data-mobile-cards]')).toBeVisible({ timeout: 90_000 });
    const tile = page.locator('[data-mobile-cards] button', { hasText: 'Morning bus' });
    await expect(tile).toBeVisible({ timeout: 30_000 });
    await tile.click();
    const sheet = page.locator('[data-bus-sheet]');
    await expect(sheet).toBeVisible();
    await expect.poll(async () => {
      const m = await measure(page, '[data-bus-sheet]');
      return !!(m.marker && m.map && m.map.height > 400 && inside(m.marker, m.map));
    }, { message: 'the bus is on the full map', timeout: 30_000 }).toBe(true);
  });
});
