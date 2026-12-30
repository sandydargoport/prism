import { test, expect, type Page } from './helpers/test';
import { waitForQuiet } from './helpers/network';
import { getSeededParentId } from './helpers/auth';
import { TODAY_TEMPLATE, DEFAULT_TEMPLATE } from '../src/lib/constants/layoutTemplates';
import { deleteLayout } from './helpers/cleanup';
import { onCanvas } from './helpers/canvasEditor';
import { openDock } from './helpers/dock';

/**
 * The dock on the wall (#922, #1446): nothing at rest, the Menu tab on a tap,
 * a labelled one-row dock from the tab, gone after ten quiet seconds, and More with every other page and
 * this screen's jobs. Measured, at the wall's size and the small tablet's.
 */
const HAS_TEST_DB = process.env.E2E_HAS_TEST_DB === '1';
const PIN = process.env.E2E_PIN || '1234';

test.describe('the dock on the wall', () => {
  test.skip(!HAS_TEST_DB, 'needs the seeded test database to log in and create a dashboard');
  test.setTimeout(90_000);

  // This screen's Auto-hide navigation (#1232): on, the dock tucks behind the
  // Menu tab; off, it stays on screen. Set before the page loads.
  async function autoHide(page: Page, on: boolean) {
    await page.addInitScript((v) => window.localStorage.setItem('prism:auto-hide-ui', v), String(on));
  }

  async function openToday(page: Page, opts: { autoHide?: boolean } = {}) {
    await autoHide(page, opts.autoHide ?? true);
    const login = await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } });
    expect(login.ok(), 'precondition: login must succeed').toBe(true);
    const layout = await (await page.request.post('/api/layouts', { data: { name: `Dock e2e ${Date.now()}`, widgets: TODAY_TEMPLATE.widgets, view: 'today' } })).json();
    await page.goto(`/d/${layout.slug}`);
    await page.locator('[data-today-clock]').waitFor({ timeout: 60_000 });
    return layout as { id: string };
  }

  async function openGrid(page: Page) {
    await autoHide(page, false);
    const login = await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } });
    expect(login.ok(), 'precondition: login must succeed').toBe(true);
    const layout = await (await page.request.post('/api/layouts', { data: { name: `Dock grid e2e ${Date.now()}`, widgets: DEFAULT_TEMPLATE.widgets } })).json();
    await page.goto(`/d/${layout.slug}`);
    await page.locator('.widget-cell[data-widget="shopping"]').waitFor({ timeout: 60_000 });
    return layout as { id: string };
  }

  /** The dock's top edge, and the lowest edge of what is in `selector`. */
  async function dockAndFoot(page: Page, selector: string) {
    return page.evaluate((sel) => {
      const dock = document.querySelector('[data-dock]')!.getBoundingClientRect();
      const foot = Math.max(...[...document.querySelectorAll(sel)].map((el) => el.getBoundingClientRect().bottom));
      return { dockTop: dock.top, dockBottom: dock.bottom, foot };
    }, selector);
  }

  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 800 }]) {
    test(`Auto-hide navigation off: the dock stays on Glance, and the scene ends above it, at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.clock.install();
      const layout = await openToday(page, { autoHide: false });
      try {
        await expect(page.locator('[data-dock-menu]')).toHaveCount(0);
        await expect(page.locator('[data-dock]')).toHaveAttribute('data-dock-mode', 'page');
        await page.mouse.click(viewport.width / 2, viewport.height / 2);
        await page.clock.runFor(11_000);
        await expect(page.locator('[data-dock]')).not.toHaveAttribute('aria-hidden', 'true');
        const m = await dockAndFoot(page, '[data-today-scene]');
        expect(m.dockBottom, 'the dock is on screen').toBeLessThanOrEqual(viewport.height);
        expect(m.foot, 'the scene ends above the dock').toBeLessThanOrEqual(m.dockTop + 0.5);
        expect(m.dockTop - m.foot, 'and does not leave a band of empty screen').toBeLessThanOrEqual(24);
      } finally {
        await deleteLayout(page, layout.id);
      }
    });

    test(`Auto-hide navigation off: the dock stays on a grid dashboard, and the widgets end above it, at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.clock.install();
      const layout = await openGrid(page);
      try {
        await page.clock.runFor(11_000);
        await expect(page.locator('[data-dock]')).not.toHaveAttribute('aria-hidden', 'true');
        const m = await dockAndFoot(page, '.widget-cell');
        expect(m.foot, 'the lowest widget ends above the dock').toBeLessThanOrEqual(m.dockTop + 0.5);
      } finally {
        await deleteLayout(page, layout.id);
      }
    });
  }

  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1280, height: 800 }]) {
    test(`nothing at rest, the Menu tab on a tap, a labelled one-row dock from it, gone after ten seconds, at ${viewport.width}x${viewport.height}`, async ({ page }) => {
      await page.setViewportSize(viewport);
      // The clock is installed so the ten seconds can pass at once; taps are
      // raw mouse events, which need no animation frames.
      await page.clock.install();
      const layout = await openToday(page);
      try {
        await expect(page.locator('[data-dock-menu]')).toBeHidden();
        await expect(page.locator('[data-dock]')).toHaveAttribute('aria-hidden', 'true');
        await expect(page.locator('aside')).toHaveCount(0); // no rail on the wall
        const clockBefore = await page.locator('[data-today-clock]').boundingBox();

        await page.mouse.click(viewport.width / 2, viewport.height / 2);
        await expect(page.locator('[data-dock-menu]')).toBeVisible();
        await page.locator('[data-dock-menu]').click();
        await expect(page.locator('[data-dock]')).not.toHaveAttribute('aria-hidden', 'true');
        const m = await page.evaluate(() => {
          const items = [...document.querySelectorAll('[data-dock] > a, [data-dock] > button')];
          return items.map((el) => {
            const r = el.getBoundingClientRect();
            return { text: (el.textContent ?? '').trim(), top: r.top, w: r.width, h: r.height, left: r.left, right: r.right };
          });
        });
        expect(m.length).toBe(8); // six pages, More, Sign in
        for (const item of m) {
          expect(item.text.length, 'every item is labelled').toBeGreaterThan(0);
          expect(item.w).toBeGreaterThanOrEqual(44);
          expect(item.h).toBeGreaterThanOrEqual(44);
          expect(item.left).toBeGreaterThanOrEqual(0);
          expect(item.right).toBeLessThanOrEqual(viewport.width);
        }
        const tops = m.map((i) => i.top);
        expect(Math.max(...tops) - Math.min(...tops), 'one row').toBeLessThanOrEqual(2);
        expect(await page.locator('[data-today-clock]').boundingBox(), 'nothing on the page moves').toEqual(clockBefore);

        await page.clock.runFor(11_000);
        await expect(page.locator('[data-dock]')).toHaveAttribute('aria-hidden', 'true');
        await expect(page.locator('[data-dock-menu]')).toBeHidden();
        // A tap brings the tab back up.
        await page.mouse.click(viewport.width / 2, viewport.height / 2);
        await expect(page.locator('[data-dock-menu]')).toBeVisible();
        await page.waitForTimeout(400); // its slide up

        // #989: a tab on the bottom edge, holding Menu...
        const tab = page.locator('[data-dock-menu-tab]');
        await expect(tab).toContainText('Menu');
        const rest = (await tab.boundingBox())!;
        // ...that can be read with no photo behind it, in either theme, and at
        // night, when Today dims the page behind it. The tab is its own glass,
        // so what is read is its text against that glass laid over the page.
        // Colours go through a canvas, since Chromium reports some (Tailwind's
        // colour-mix ones) in oklab rather than rgb.
        const contrast = await tab.evaluate((el) => {
          if (document.documentElement.hasAttribute('data-wallpaper')) return 99;
          const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
          const rgba = (c: string): [number, number, number, number] => {
            ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
            const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data;
            return [r, g, b, a / 255];
          };
          const lum = ([r, g, b]: number[]) => {
            const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
            return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
          };
          // The page's own ground: the painted backgrounds under the tab, top
          // down, laid over white.
          const layers: Array<[number, number, number, number]> = [];
          for (const e of document.elementsFromPoint(innerWidth / 2, innerHeight - 60)) {
            if (e.closest('[data-dock-menu]')) continue;
            const c = rgba(getComputedStyle(e).backgroundColor);
            if (c[3] > 0) layers.push(c);
            if (c[3] >= 1) break;
          }
          let ground = [255, 255, 255];
          for (const [r, g, b, a] of layers.reverse()) ground = [r, g, b].map((v, i) => v * a + ground[i]! * (1 - a));
          const [r, g, b, a] = rgba(getComputedStyle(el).backgroundColor);
          const glass = [r, g, b].map((v, i) => v * a + ground[i]! * (1 - a));
          const text = lum(rgba(getComputedStyle(el).color));
          const seen = lum(glass);
          return (Math.max(text, seen) + 0.05) / (Math.min(text, seen) + 0.05);
        });
        expect(contrast, 'Menu readable on the page').toBeGreaterThanOrEqual(3);
        // ...and over the wallpaper, even where a pale page (the bus map) sits
        // behind it: the tab's own glass over white, against its text. Its
        // colours ease over half a second, so the change is read with the
        // easing off.
        const overPale = await tab.evaluate((el) => {
          const ease = el.style.transition;
          el.style.transition = 'none';
          document.documentElement.setAttribute('data-wallpaper', '');
          const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
          const rgba = (c: string): [number, number, number, number] => {
            ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1);
            const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data;
            return [r, g, b, a / 255];
          };
          const lum = ([r, g, b]: number[]) => {
            const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
            return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
          };
          const cs = getComputedStyle(el);
          const [r, g, b, a] = rgba(cs.backgroundColor);
          const glass = [r, g, b].map((v) => v * a + 255 * (1 - a));
          const text = lum(rgba(cs.color));
          const ground = lum(glass);
          document.documentElement.removeAttribute('data-wallpaper');
          el.style.transition = ease;
          return (Math.max(text, ground) + 0.05) / (Math.min(text, ground) + 0.05);
        });
        expect(overPale, 'Menu readable over the wallpaper on a pale page').toBeGreaterThanOrEqual(4.5);
        expect(Math.abs(rest.y + rest.height - viewport.height), 'on the bottom edge').toBeLessThanOrEqual(1);
        // ...and a tap on it brings the dock.
        await page.locator('[data-dock-menu]').click();
        await expect(page.locator('[data-dock]')).not.toHaveAttribute('aria-hidden', 'true');
      } finally {
        await deleteLayout(page, layout.id);
      }
    });
  }

  test('Reload in More drops the saved copy of the app, and waits for a server that does not answer', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const layout = await openToday(page);
    const saved = () => page.evaluate(() => caches.has('an-old-version'));
    const reconnecting = page.locator('[data-reconnecting]');
    let loads = 0;
    page.on('load', () => { loads += 1; });
    try {
      await page.evaluate(async () => { await caches.open('an-old-version'); });
      await page.route('**/api/health', (route) => route.abort());
      await openDock(page);
      await page.locator('[data-dock-more]').click();
      await page.locator('[data-dock-more-panel] [data-screen-job="reload"]').click();
      await expect(reconnecting).toContainText('Reconnecting to Prism');
      expect(await saved(), 'kept with no answer').toBe(true);
      expect(loads, 'not reloaded with no answer').toBe(0);

      const loaded = page.waitForEvent('load');
      await page.unroute('**/api/health');
      await loaded;
      await expect(reconnecting).toHaveCount(0);
      expect(await saved(), 'dropped').toBe(false);
    } finally {
      await deleteLayout(page, layout.id);
    }
  });

  test('More has every other page, Settings, Help and this screen\'s jobs', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const layout = await openToday(page);
    try {
      await openDock(page);
      const onDock = await page.locator('[data-dock] [data-dock-item]').evaluateAll((els) => els.map((e) => e.getAttribute('data-dock-item')));
      await page.locator('[data-dock-more]').click();
      const panel = page.locator('[data-dock-more-panel]');
      await expect(panel).toBeVisible();
      const inMore = await panel.locator('[data-dock-item]').evaluateAll((els) => els.map((e) => e.getAttribute('data-dock-item')));
      expect(inMore).toContain('/settings');
      expect(inMore).toContain('/help');
      expect(onDock.filter((h) => inMore.includes(h)), 'no page in both').toEqual([]);
      await expect(panel.locator('[data-screen-job="reload"]')).toBeVisible();
      await expect(panel.locator('[data-screen-job="screensaver"]')).toBeVisible();
      // #1151: Today is the built-in dashboard, and it is edited like any other.
      await expect(panel.locator('[data-screen-job="edit"]')).toBeVisible();
      // #1006: every job is named, the same way, in the same pill.
      await expect(panel.locator('[data-screen-job="away"]')).toBeVisible();
      await expect(panel.locator('[data-screen-job="babysitter"]')).toBeVisible();
      // #1257: Settings, Help and Sign in are tiles under Prism, not a pill row.
      await expect(panel.locator('[data-dock-more-top]')).toHaveCount(0);
      await expect(panel.locator('[data-dock-prism] [data-dock-item="/settings"]')).toBeVisible();
      await expect(panel.locator('[data-dock-prism] [data-dock-item="/help"]')).toBeVisible();
      await expect(panel.locator('[data-dock-prism] [data-dock-sign]')).toBeVisible();
      await expect(panel.locator('[data-dock-more-grid] [data-dock-item="/settings"]'), 'Settings is not a page tile').toHaveCount(0);
      // #1257: on a wall, This screen, then Pages, then Prism, top to bottom.
      const order = await panel.locator('[data-dock-more-group]').evaluateAll((els) => els
        .map((e) => ({ group: e.getAttribute('data-dock-more-group'), top: e.getBoundingClientRect().top }))
        .sort((a, b) => a.top - b.top).map((g) => g.group));
      expect(order, 'group order on a wall').toEqual(['screen', 'pages', 'prism']);
      await expect(panel.getByText('Pages', { exact: true })).toBeVisible();
      await expect(panel.getByText('Prism', { exact: true })).toBeVisible();
      // #1257: one tile style across the three groups: one height, one border,
      // one corner, the icon above the name.
      const tiles = await panel.locator('[data-dock-more-tiles] > *').evaluateAll((els) => els.map((e) => {
        const r = e.getBoundingClientRect();
        const cs = getComputedStyle(e);
        const icon = e.querySelector('svg')!.getBoundingClientRect();
        const name = [...e.querySelectorAll('span')].find((x) => (x.textContent ?? '').trim())!.getBoundingClientRect();
        return {
          tile: e.getAttribute('data-dock-item') ?? e.getAttribute('data-screen-job') ?? (e.hasAttribute('data-dock-sign') ? 'sign' : '?'),
          h: Math.round(r.height), border: cs.borderTopWidth, radius: cs.borderTopLeftRadius, above: icon.bottom <= name.top + 1, icon: Math.round(icon.width),
        };
      }));
      expect(tiles.map((x) => x.tile)).toEqual(expect.arrayContaining(['edit', '/help', '/settings', 'sign']));
      expect(new Set(tiles.map((x) => x.h)).size, `one height for every tile: ${JSON.stringify(tiles)}`).toBe(1);
      expect(new Set(tiles.map((x) => x.border)).size, `one border: ${JSON.stringify(tiles)}`).toBe(1);
      expect(new Set(tiles.map((x) => x.radius)).size, `one corner: ${JSON.stringify(tiles)}`).toBe(1);
      expect(new Set(tiles.map((x) => x.icon)).size, `one icon size: ${JSON.stringify(tiles)}`).toBe(1);
      for (const x of tiles) expect(x.above, `${x.tile}: icon above its name`).toBe(true);
      // The modes stay one tap away, under This screen, apart from the pages.
      await expect(panel.locator('[data-dock-screen-jobs] [data-screen-job="babysitter"]')).toHaveText('Babysitter mode');
      await expect(panel.locator('[data-dock-pages] [data-screen-job]'), 'no mode among the pages').toHaveCount(0);
      const jobs = await panel.locator('[data-screen-job]').evaluateAll((els) => els.map((e) => ({
        job: e.getAttribute('data-screen-job'), text: (e.textContent ?? '').trim(), h: Math.round(e.getBoundingClientRect().height),
      })));
      for (const j of jobs) expect(j.text, `${j.job} has a name`).not.toBe('');
      // A mode is not confused with the page of the same name.
      expect(jobs.find((j) => j.job === 'babysitter')!.text).toBe('Babysitter mode');
      expect(jobs.find((j) => j.job === 'away')!.text).toBe('Away mode');
      expect(new Set(jobs.map((j) => j.h)).size, `one height for every job: ${JSON.stringify(jobs)}`).toBe(1);
      // Tiles like the pages (#1006): five a row, each job's icon above its name.
      for (const grid of ['[data-dock-more-grid]', '[data-dock-jobs-grid]', '[data-dock-prism-grid]']) {
        const cols = await panel.locator(grid).evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
        expect(cols, `${grid}: five a row`).toBe(5);
      }
      const stacked = await panel.locator('[data-screen-job]').evaluateAll((els) => els.map((e) => {
        const icon = e.querySelector('svg')!.getBoundingClientRect();
        const name = [...e.querySelectorAll('span')].find((x) => (x.textContent ?? '').trim())!.getBoundingClientRect();
        return { job: e.getAttribute('data-screen-job'), above: icon.bottom <= name.top + 1, size: Math.round(icon.width), top: Math.round(icon.top) };
      }));
      for (const j of stacked) expect(j.above, `${j.job}: icon above its name`).toBe(true);
      expect(new Set(stacked.map((j) => j.size)).size, `one icon size: ${JSON.stringify(stacked)}`).toBe(1);
      expect(new Set(stacked.map((j) => j.top)).size, `icons on one line: ${JSON.stringify(stacked)}`).toBe(1);
    } finally {
      await deleteLayout(page, layout.id);
    }
  });

  // #1257: This screen is in More on every page, and Edit layout from a page
  // opens the editor on the screen's dashboard: its canvas (#1283).
  test('on /chores More has This screen, and Edit layout opens the editor on the dashboard', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const login = await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } });
    expect(login.ok(), 'precondition: login must succeed').toBe(true);
    const layout = await (await page.request.post('/api/layouts', { data: { name: `Dock e2e ${Date.now()}`, widgets: TODAY_TEMPLATE.widgets, view: 'today' } })).json() as { id: string; slug: string };
    try {
      await page.goto(`/d/${layout.slug}/chores`);
      await expect(page.locator('[data-dock]')).toBeVisible({ timeout: 60_000 });
      await page.locator('[data-dock-more]').click();
      const panel = page.locator('[data-dock-more-panel]');
      const jobs = panel.locator('[data-dock-screen-jobs]');
      await expect(jobs).toBeVisible();
      for (const j of ['edit', 'reload', 'away', 'babysitter', 'screensaver']) await expect(jobs.locator(`[data-screen-job="${j}"]`)).toBeVisible();
      const first = await panel.locator('[data-dock-more-group]').first().getAttribute('data-dock-more-group');
      expect(first, 'This screen leads on a wall').toBe('screen');
      await jobs.locator('[data-screen-job="edit"]').click();
      await onCanvas(page);
      expect(new URL(page.url()).pathname, 'the editor is open on the dashboard').toBe(`/edit/${layout.id}`);
    } finally {
      await deleteLayout(page, layout.id);
    }
  });

  // #923: the dock stays on every other page, marks where you are, never
  // covers the page's last row, and Home goes back to the screen's dashboard.
  for (const path of ['/chores', '/shopping', '/calendar']) {
    test(`the dock stays on ${path}, marks it, and keeps the page clear of it`, async ({ page }) => {
      await page.setViewportSize({ width: 1920, height: 1080 });
      const login = await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } });
      expect(login.ok()).toBe(true);
      await page.goto(`${path}?from=kitchen`);
      const dock = page.locator('[data-dock]');
      await expect(dock).toBeVisible({ timeout: 60_000 });
      await expect(dock).not.toHaveAttribute('aria-hidden', 'true');
      await expect(page.locator(`[data-dock-item="${path}"]`)).toHaveAttribute('aria-current', 'page');
      await expect(page.locator('[data-dock-item="/"]'), 'Home goes back to the screen\'s dashboard').toHaveAttribute('href', '/d/kitchen');
      // Scroll everything to the end: the last thing on the page ends above
      // the dock. Measured again until it holds, since a list that loads
      // after the first scroll lands unscrolled.
      const measure = () => page.evaluate(async () => {
        for (const el of [document.scrollingElement, ...document.querySelectorAll('main *')]) {
          if (el && el.scrollHeight > el.clientHeight + 4) el.scrollTop = el.scrollHeight;
        }
        await new Promise((r) => setTimeout(r, 300));
        const dockTop = document.querySelector('[data-dock]')!.getBoundingClientRect().top;
        const main = document.querySelector('main')!;
        let lowest = 0;
        for (const el of main.querySelectorAll('*')) {
          const r = el.getBoundingClientRect();
          if (el.closest('[data-dock]')) continue;
          if (r.width > 0 && r.height > 0 && r.bottom <= innerHeight + 1 && getComputedStyle(el).visibility !== 'hidden') {
            const text = (el as HTMLElement).innerText?.trim();
            if (text && el.children.length === 0) lowest = Math.max(lowest, r.bottom);
          }
        }
        // The page beside the dock reserves the dock's height at its foot,
        // which is what lets a list's last row scroll clear of it.
        const shell = document.querySelector('[data-dock]')!.parentElement!;
        const pageMain = shell.querySelector(':scope > main') as HTMLElement;
        const reserved = parseFloat(getComputedStyle(pageMain).paddingBottom);
        return { dockTop, lowest, reserved, under: innerHeight - dockTop };
      });
      let m = await measure();
      await expect.poll(async () => { m = await measure(); return m.lowest - m.dockTop; },
        { message: 'the last visible text ends above the dock', timeout: 15_000 }).toBeLessThanOrEqual(0);
      expect(m.reserved, 'room for the dock at the foot of the page').toBeGreaterThanOrEqual(m.under);
    });
  }

  // #924: one navigation everywhere. Portrait and phones use the same dock;
  // the rail and the portrait bar are gone.
  for (const screen of [
    { name: 'portrait tablet', width: 1080, height: 1920, pages: 6 },
    { name: 'phone', width: 390, height: 844, pages: 5 },
  ]) {
    test(`the ${screen.name} uses the dock and nothing else`, async ({ page }) => {
      await page.setViewportSize({ width: screen.width, height: screen.height });
      const login = await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } });
      expect(login.ok()).toBe(true);
      await page.goto('/chores');
      const dock = page.locator('[data-dock]');
      await expect(dock).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('aside'), 'no rail').toHaveCount(0);
      await expect(page.locator('[data-portrait-nav]'), 'no portrait bar').toHaveCount(0);
      const m = await dock.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const items = [...el.querySelectorAll(':scope > a, :scope > button')].map((i) => i.getBoundingClientRect());
        return { left: r.left, right: r.right, bottom: r.bottom, items: items.map((i) => ({ w: i.width, h: i.height })), pages: el.querySelectorAll(':scope > a').length };
      });
      expect(m.pages).toBe(screen.pages);
      expect(m.left).toBeGreaterThanOrEqual(0);
      expect(m.right).toBeLessThanOrEqual(screen.width);
      expect(m.bottom).toBeLessThanOrEqual(screen.height);
      for (const i of m.items) {
        expect(i.w).toBeGreaterThanOrEqual(44);
        expect(i.h).toBeGreaterThanOrEqual(44);
      }
      // The round button (a page's Add) sits above the dock, never on it.
      const fab = page.locator('[data-page-add]');
      if (await fab.count()) {
        const f = await fab.boundingBox();
        const d = await dock.boundingBox();
        expect(f!.y + f!.height, 'tools button above the dock').toBeLessThanOrEqual(d!.y);
      }
    });
  }

  // On a phone the dock is see-through glass, so the page reads through it as
  // it scrolls under; on the wall it stays solid.
  test('on a phone the dock is see-through glass; on the wall it is solid', async ({ page }) => {
    const look = async () => page.locator('[data-dock]').evaluate((el) => {
      const cs = getComputedStyle(el);
      // rgb(r, g, b, a), rgb(r g b / a), or another space such as oklab(l a b / alpha).
      const args = /\(([^)]+)\)/.exec(cs.backgroundColor)?.[1] ?? '';
      const alpha = args.includes('/') ? args.split('/')[1]?.trim() : args.split(',')[3]?.trim();
      return { alpha: alpha === undefined ? 1 : Number(alpha), blur: cs.backdropFilter || (cs as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter || '' };
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/chores');
    await expect(page.locator('[data-dock]')).toBeVisible({ timeout: 60_000 });
    const phone = await look();
    expect(phone.alpha, 'the phone dock lets the page through').toBeLessThan(0.8);
    expect(phone.blur, 'and blurs it').toContain('blur');

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/chores');
    await expect(page.locator('[data-dock]')).toBeVisible({ timeout: 60_000 });
    expect((await look()).alpha, 'the wall dock is solid').toBe(1);
  });

  // #1353: from a phone you edit a screen, never the phone. More has Edit a
  // screen under Screens, and the editor says which screen it is.
  test('on a phone, More > Edit a screen opens a screen\'s editor, which says it is not this phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const login = await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } });
    expect(login.ok()).toBe(true);
    await page.goto('/chores');
    await expect(page.locator('[data-dock]')).toBeVisible({ timeout: 60_000 });
    await page.locator('[data-dock-more]').click();
    const panel = page.locator('[data-dock-more-panel]');
    await expect(panel).toBeVisible();
    const groups = await panel.locator('[data-dock-more-group]').evaluateAll((els) => els.map((e) => e.getAttribute('data-dock-more-group')));
    expect(groups.indexOf('screens'), 'Screens after Pages').toBeGreaterThan(groups.indexOf('pages'));
    expect(groups.indexOf('screens'), 'Screens before Prism').toBeLessThan(groups.indexOf('prism'));
    const tile = panel.locator('[data-dock-more-group="screens"] [data-screen-job="edit-a-screen"]');
    await expect(tile).toHaveText('Edit a screen');
    // Measured once the panel has finished opening (it zooms in).
    await expect.poll(async () => (await tile.boundingBox())?.x ?? -1, { message: 'the tile settles inside the phone' }).toBeGreaterThanOrEqual(0);
    const box = (await tile.boundingBox())!;
    expect(box.width, 'a tile a finger can hit').toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, 'inside the phone').toBeLessThanOrEqual(390);
    await expect(page.locator('[data-screen-job="edit"]'), 'no Edit layout on a phone').toHaveCount(0);

    const { displays } = await (await page.request.get('/api/displays')).json() as { displays: Array<{ id: string; name: string }> };
    await tile.click();
    if (displays.length > 1) {
      await page.waitForURL((u) => u.pathname === '/settings' && u.searchParams.get('section') === 'displays', { timeout: 60_000 });
      return;
    }
    await onCanvas(page);
    const path = new URL(page.url()).pathname;
    if (displays.length === 1) expect(path, 'the one screen\'s editor').toBe(`/screens/${displays[0]!.id}`);
    else expect(path, 'the default dashboard\'s editor').toMatch(/^\/edit\//);
    const line = page.locator('[data-editing-not-this-phone]');
    await expect(line).toHaveText(/^You are editing .+, not this phone\.$/);
    if (displays.length === 1) await expect(line).toHaveText(`You are editing ${displays[0]!.name}, not this phone.`);
    const title = (await page.locator('[data-canvas-editor] header h1').boundingBox())!;
    const under = (await line.boundingBox())!;
    expect(under.y, 'the line is under the title').toBeGreaterThanOrEqual(title.y + title.height - 1);
    expect(under.x + under.width, 'and inside the phone').toBeLessThanOrEqual(390);
  });

  // #1020, #1354: on a phone the round button is a page's Add and nothing
  // else, so the dashboard has none; its cards' tools are under More > This
  // phone.
  test('on a phone: no round button on the dashboard, This phone has Cards and Reorder, and Shopping\'s round button is its one Add', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const login = await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } });
    expect(login.ok()).toBe(true);
    await page.goto('/');
    await expect(page.locator('[data-mobile-cards]')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('[data-page-add], [data-mobile-options]'), 'no round button on the dashboard').toHaveCount(0);

    // Cards opens once More has gone.
    const more = page.locator('[data-dock-more-panel]');
    await page.locator('[data-dock-more]').click();
    await more.locator('[data-phone-job="cards"]').click();
    const cards = page.locator('[data-phone-cards]');
    await expect(cards).toBeVisible();
    await expect(more).toHaveCount(0);
    await expect(cards.getByText('Rows', { exact: true })).toBeVisible();
    await cards.locator('[data-phone-cards-done]').click();
    await expect(cards).toHaveCount(0);

    // Reorder: a Done bar above the dock, and Done ends it.
    await page.locator('[data-dock-more]').click();
    await more.locator('[data-phone-job="reorder"]').click();
    const bar = page.locator('[data-reorder-done-bar]');
    await expect(bar).toBeVisible();
    const [b, d] = await Promise.all([bar.boundingBox(), page.locator('[data-dock]').boundingBox()]);
    expect(b!.y + b!.height, 'the Done bar sits above the dock').toBeLessThanOrEqual(d!.y);
    expect(b!.x).toBeGreaterThanOrEqual(0);
    expect(b!.x + b!.width, 'inside the phone').toBeLessThanOrEqual(390);
    await bar.locator('[data-reorder-done]').click();
    await expect(bar).toHaveCount(0);
    await expect(page.locator('[data-mobile-cards]')).toBeVisible();

    await page.goto('/shopping');
    await expect(page.locator('[data-shopping-manage]')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('[data-mobile-options]'), 'no options button anywhere').toHaveCount(0);
    // #1028: on a subpage the round button is the page's Add; here it brings up the add field.
    const add = page.locator('[data-page-add]');
    await expect(add).toHaveAttribute('aria-label', 'Add item');
    await add.click();
    await expect(page.locator('[data-shopping-add]')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Add List' }), 'New list is in the menu, not a second "+"').toHaveCount(0);
    await page.getByRole('button', { name: 'More options', exact: true }).click();
    await expect(page.getByRole('menuitem', { name: 'New list' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Scan Barcode' })).toBeVisible();
    await page.keyboard.press('Escape');

    // Chores: the header's title, badge and buttons do not overlap.
    await page.goto('/chores');
    await expect(page.locator('[data-chores-manage]')).toBeVisible({ timeout: 60_000 });
    const hdr = await page.evaluate(() => {
      const box = (e: Element | null) => e?.getBoundingClientRect() ?? null;
      const title = box(document.querySelector('h1'));
      const parts = [document.querySelector('h1'), document.querySelector('[data-chores-due-badge]'), document.querySelector('[data-chores-manage]')]
        .filter(Boolean).map((e) => e!.getBoundingClientRect());
      let overlaps = 0;
      for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
        const a = parts[i]!, b = parts[j]!;
        if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) overlaps++;
      }
      return { titleWidth: title?.width ?? 0, overlaps };
    });
    await expect.poll(() => page.locator('h1').first().evaluate((e) => e.getBoundingClientRect().width), { message: 'the title has room' }).toBeGreaterThan(30);
    expect(hdr.overlaps, 'nothing in the header overlaps').toBe(0);
    // #1034: the header's buttons sit inside it, with room above and below.
    const inside = await page.locator('[data-subpage-header]').evaluate((h) => {
      const r = h.getBoundingClientRect();
      return [...h.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().height > 0).map((b) => {
        const x = b.getBoundingClientRect(); return { top: x.top - r.top, bottom: r.bottom - x.bottom };
      });
    });
    for (const b of inside) { expect(b.top, 'room above').toBeGreaterThanOrEqual(4); expect(b.bottom, 'room below').toBeGreaterThanOrEqual(4); }

    // #1036: no screensaver on a phone.
    await page.goto('/');
    await expect(page.locator('[data-mobile-cards]')).toBeVisible({ timeout: 60_000 });
    await page.evaluate(() => window.dispatchEvent(new Event('prism:screensaver')));
    await page.waitForTimeout(1500);
    await expect(page.locator('[data-screensaver]'), 'no screensaver on a phone').toHaveCount(0);

    // #1068: the current page's highlight is a rounded rectangle inside a
    // rounded bar, not a pill that squashes into an oval round "Shopping".
    await page.goto('/shopping');
    const current = page.locator('[data-dock] [aria-current="page"]');
    await expect(current).toBeVisible({ timeout: 60_000 });
    const corners = await page.evaluate(() => ({
      item: parseFloat(getComputedStyle(document.querySelector('[data-dock] [aria-current="page"]')!).borderTopLeftRadius),
      bar: parseFloat(getComputedStyle(document.querySelector('[data-dock]')!).borderTopLeftRadius),
    }));
    expect(corners.item, 'highlight corner').toBeLessThanOrEqual(16);
    expect(corners.bar, 'bar corner').toBeLessThanOrEqual(24);

    // #1036: menus have small corners, so their first and last items are not cut by the curve.
    await page.goto('/shopping');
    await page.getByRole('button', { name: 'More options', exact: true }).click();
    const radius = await page.getByRole('menu').evaluate((m) => parseFloat(getComputedStyle(m).borderTopLeftRadius));
    expect(radius, 'menu corner radius').toBeLessThanOrEqual(12);
    // #1064: and no focus ring drawn round the open menu, a thick rounded
    // outline that read as a bubble around it (the ring is a box-shadow).
    await page.waitForTimeout(300);
    const ring = await page.getByRole('menu').evaluate((m) => getComputedStyle(m).boxShadow);
    expect(ring.match(/0px 0px 0px [1-9]/g) ?? [], 'no focus ring round the menu').toEqual([]);
    await page.keyboard.press('Escape');

    // Never over an open window: on Shopping, open one and the round button goes.
    await page.goto('/shopping');
    await expect(add).toBeVisible({ timeout: 60_000 });
    await page.evaluate(() => { const d = document.createElement('div'); d.setAttribute('role', 'dialog'); d.id = 'probe-dialog'; document.body.appendChild(d); });
    await expect(add).toBeHidden();
    await page.evaluate(() => document.getElementById('probe-dialog')?.remove());
    await expect(add).toBeVisible();
  });

  // #1028: on every subpage the round button is that page's Add, the header has
  // no "+" of its own, and the header is solid (it looked fuzzy over a photo).
  for (const [path, label] of [
    ['/calendar', 'Add Event'], ['/chores', 'Add chore'], ['/tasks', 'Add task'], ['/meals', 'Add meal'],
    ['/messages', 'Add message'], ['/recipes', 'Add recipe'], ['/wishes', 'Add wish'], ['/goals', 'Add goal'],
  ] as const) {
    test(`on a phone, ${path}: the round button is "${label}" and the header has no "+"`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const login = await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } });
      expect(login.ok()).toBe(true);
      await page.goto(path);
      const add = page.locator('[data-page-add]');
      await expect(add).toBeVisible({ timeout: 60_000 });
      await expect(add).toHaveAttribute('aria-label', label);
      await expect(page.locator('header svg.lucide-plus'), 'no "+" in the header').toHaveCount(0);
      const header = page.locator('[data-subpage-header]');
      if (await header.count()) {
        const alpha = await header.evaluate((e) => { const m = getComputedStyle(e).backgroundColor.match(/[\d.]+/g)!.map(Number); return m.length > 3 ? m[3] : 1; });
        expect(alpha, 'a solid header').toBe(1);
      }
      await add.click();
      await expect(page.getByRole('dialog').first(), 'it opens the add form').toBeVisible({ timeout: 15_000 });
    });
  }

  // #925: the household chooses the dock's pages; the rest stay in More.
  test('a page put on the dock takes a place there and the sixth moves into More', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const login = await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } });
    expect(login.ok()).toBe(true);
    const before = (await (await page.request.get('/api/settings')).json()).settings?.dockPages ?? null;
    try {
      const chosen = ['/', '/calendar', '/chores', '/shopping', '/meals', '/recipes'];
      expect((await page.request.patch('/api/settings', { data: { key: 'dockPages', value: chosen } })).ok()).toBe(true);
      await page.addInitScript(() => localStorage.removeItem('prism-dock-pages'));
      await page.goto('/chores');
      const onDock = page.locator('[data-dock] [data-dock-item]');
      await expect(onDock).toHaveCount(6, { timeout: 60_000 });
      await expect(page.locator('[data-dock] [data-dock-item="/recipes"]')).toBeVisible();
      await expect(page.locator('[data-dock] [data-dock-item="/photos"]')).toHaveCount(0);
      await page.locator('[data-dock-more]').click();
      await expect(page.locator('[data-dock-more-panel] [data-dock-item="/photos"]')).toBeVisible();
    } finally {
      await page.request.patch('/api/settings', { data: { key: 'dockPages', value: before ?? ['/', '/calendar', '/chores', '/shopping', '/meals', '/photos'] } });
    }
  });

  // #1087: on a phone a swipe from the screen's edge moves along the dock's
  // row; one in the middle is the page's own (Calendar's dates) and does not.
  test('on a phone, a swipe from the edge moves to the next or previous page', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    await page.goto('/calendar');
    await expect(page.getByRole('navigation', { name: 'Pages' })).toBeVisible({ timeout: 60_000 });
    // The phone check settles after the first paint; swipe once it has.
    await waitForQuiet(page);
    await page.waitForTimeout(1000);
    const row = await page.getByRole('navigation', { name: 'Pages' }).locator('a[href]').evaluateAll((as) => as.map((a) => new URL((a as HTMLAnchorElement).href).pathname));
    const at = row.indexOf('/calendar');
    expect(at, 'Calendar is on the dock').toBeGreaterThan(0);
    const swipe = (fromX: number, toX: number) => page.evaluate(([a, b]) => {
      const target = document.elementFromPoint(a, 400) ?? document.body;
      const t = (x: number) => [new Touch({ identifier: 0, target, clientX: x, clientY: 400 })];
      target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: t(a), targetTouches: t(a), changedTouches: t(a) }));
      target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], targetTouches: [], changedTouches: t(b) }));
    }, [fromX, toX] as const);

    // In the middle: the page's own swipe, the page stays.
    await swipe(200, 60);
    await page.waitForTimeout(800);
    expect(new URL(page.url()).pathname).toBe('/calendar');
    // From the right edge: the next page.
    await swipe(385, 220);
    await page.waitForURL((u) => u.pathname === row[at + 1], { timeout: 15_000 });
    // The address changes before the page does; let the next page arrive.
    await expect(page.getByRole('navigation', { name: 'Pages' }).locator(`a[href="${row[at + 1]}"]`)).toHaveAttribute('aria-current', 'page');
    // From the left edge: back again.
    await swipe(5, 170);
    await page.waitForURL((u) => u.pathname === '/calendar', { timeout: 15_000 });
  });

  test('on the wall, an edge swipe does not change page', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    await page.goto('/calendar');
    await waitForQuiet(page);
    await page.evaluate(() => {
      const target = document.body;
      const t = (x: number) => [new Touch({ identifier: 0, target, clientX: x, clientY: 500 })];
      target.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: t(1915), targetTouches: t(1915), changedTouches: t(1915) }));
      target.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], targetTouches: [], changedTouches: t(1700) }));
    });
    await page.waitForTimeout(1500);
    expect(new URL(page.url()).pathname).toBe('/calendar');
  });
});
