import { test, expect, type Page } from './helpers/test';
import { getSeededParentId } from './helpers/auth';

/**
 * #1265, #1280: one editor everywhere. Every device edits a dashboard on a
 * canvas: the dashboard laid out at a screen's size, scaled to fit, with the
 * panels beside it on a laptop and below it on a phone. A named screen opens
 * its own editor. These measure the canvas.
 */
const HAS_TEST_DB = process.env.E2E_HAS_TEST_DB === '1';
const PIN = process.env.E2E_PIN || '1234';

type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };
const rect = (page: Page, sel: string) =>
  page.locator(sel).first().evaluate((el) => el.getBoundingClientRect().toJSON() as Rect);

async function dashboard(page: Page, widgets = [
  { i: 'clock', x: 0, y: 0, w: 16, h: 12 },
  { i: 'tasks', x: 16, y: 0, w: 16, h: 24 },
]) {
  expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
  const res = await page.request.post('/api/layouts', { data: { name: `Canvas ${Date.now()}`, view: 'grid', widgets } });
  expect(res.ok()).toBe(true);
  const layout = await res.json() as { id: string; slug: string };
  return { layout, cleanup: () => page.request.delete(`/api/layouts/${layout.id}`) };
}

/** Opens the dashboard's editor link and waits for the canvas and its panels. */
async function openCanvas(page: Page, slug: string, id: string, widget = 'clock') {
  await page.goto(`/d/${slug}?edit=1`);
  // Not a named screen: the link goes to the canvas editor in its place.
  await page.waitForURL((u) => u.pathname === `/edit/${id}`, { timeout: 60_000 });
  const frame = page.frameLocator('[data-remote-frame]');
  await expect(frame.locator(`[data-editor-widget="${widget}"]`)).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('[data-remote-edit-root] [data-editor-panels]')).toBeVisible({ timeout: 60_000 });
  // The panel for widgets is open from the start.
  await expect(page.locator('[data-editor-sheet="widgets"]')).toBeVisible();
}

const frameSize = async (page: Page) => {
  const frame = (await (await page.locator('[data-remote-frame]').elementHandle())!.contentFrame())!;
  return frame.evaluate(() => [window.innerWidth, window.innerHeight]);
};

/**
 * The editor's tabs (#1326, #1349): each label on one line, and how far the row
 * runs past its width (it scrolls sideways where they do not all fit).
 */
async function tabRow(page: Page) {
  return page.locator('[data-editor-tabs]').evaluate((nav) => ({
    overflow: nav.scrollWidth - nav.clientWidth,
    wrapped: [...nav.querySelectorAll('[data-editor-open]')].filter((b) => {
      const label = b.querySelector('span:not([aria-label])')!;
      return label.getBoundingClientRect().height > parseFloat(getComputedStyle(label).lineHeight) + 1;
    }).map((b) => b.getAttribute('data-editor-open')),
  }));
}

test.describe('canvas editor (#1265)', () => {
  test.skip(!HAS_TEST_DB, 'needs the seeded test database');
  test.setTimeout(240_000);

  test('on a laptop: the screen-sized canvas fills the room beside the panels, and no panel moves or covers it', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { layout, cleanup } = await dashboard(page);
    try {
      await openCanvas(page, layout.slug, layout.id);

      // Laid out at a screen's size: 1920 x 1080 when no named screen shows it.
      await expect(page.locator('[data-canvas-size]')).toHaveValue('1920x1080');
      await expect.poll(() => frameSize(page), { timeout: 30_000 }).toEqual([1920, 1080]);
      const picture = await rect(page, '[data-remote-picture]');
      expect(picture.width / picture.height).toBeCloseTo(1920 / 1080, 2);

      // It fills its room in one direction and fits in the other.
      const room = await rect(page, '[data-canvas-room]');
      expect(Math.abs(picture.width - room.width) < 2 || Math.abs(picture.height - room.height) < 2).toBe(true);
      expect(picture.width).toBeLessThanOrEqual(room.width + 1);
      expect(picture.height).toBeLessThanOrEqual(room.height + 1);
      // Far bigger than the old picture, which stopped at 45% of the height.
      expect(picture.height).toBeGreaterThan(900 * 0.55);

      // The panels sit beside it, clear of it, inside the window.
      const panels = await rect(page, '[data-editor-panels]');
      expect(panels.left).toBeGreaterThanOrEqual(picture.right);
      expect(panels.right).toBeLessThanOrEqual(1440);
      expect(panels.width).toBeGreaterThan(320);
      // Every tab on one line, and all in view (#1326).
      expect(await tabRow(page)).toEqual({ overflow: 0, wrapped: [] });

      // Opening each panel leaves the canvas exactly where it was.
      for (const id of ['screen', 'widgets', 'look'] as const) {
        await page.locator(`[data-editor-open="${id}"]`).click();
        const sheet = page.locator(`[data-editor-sheet="${id}"]`);
        await expect(sheet).toBeVisible();
        expect(await rect(page, '[data-remote-picture]'), `the canvas with ${id} open`).toEqual(picture);
        const s = await rect(page, `[data-editor-sheet="${id}"]`);
        expect(s.left, `${id} is beside the canvas`).toBeGreaterThanOrEqual(picture.right);
        expect(s.bottom, `${id} ends inside the window`).toBeLessThanOrEqual(900 + 0.5);
        if (id === 'screen') {
          // A device nobody named (#1349, #1527): the idle rows of New and
          // unnamed screens work, inside the panel, and it has no times until
          // it is named; Add a time asks.
          expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth), 'nothing runs past the panel').toBeLessThanOrEqual(0);
          await expect(sheet.locator('[data-screen-scope]')).toHaveText('New and unnamed screens');
          await expect(sheet.getByLabel('Idle after')).toBeVisible();
          await expect(sheet.getByLabel('By day it shows')).toBeVisible();
          await expect(sheet.getByLabel('At night it shows')).toBeVisible();
          await expect(sheet.locator('[data-switch-row]')).toHaveCount(0);
          await sheet.locator('[data-switch-add="times"]').click();
          await expect(sheet.locator('[data-name-first] [data-name-device-form]')).toBeVisible();
          await expect(sheet.locator('[data-switch-row]')).toHaveCount(0);
          await expect(sheet.locator('[data-timeline-bar]')).toHaveCount(0);
        }
      }

      // Another size: portrait fills the height instead.
      await page.locator('[data-canvas-size]').selectOption('1080x1920');
      await expect.poll(() => frameSize(page), { timeout: 30_000 }).toEqual([1080, 1920]);
      const tall = await rect(page, '[data-remote-picture]');
      expect(tall.width / tall.height).toBeCloseTo(1080 / 1920, 2);
      // The room also holds what the frame draws under the picture (#1348).
      const below = await rect(page, '[data-canvas-below]');
      // The picture takes the room less the caption's 48 px (CAPTION_ROOM), and the caption fits in it.
      expect(Math.abs(tall.height + 48 - room.height)).toBeLessThan(1.5);
      expect(tall.height + below.height).toBeLessThanOrEqual(room.height + 0.5);

      // Cancel goes back to the dashboard.
      await page.locator('[data-editor-cancel]').click();
      await page.waitForURL((u) => u.pathname === `/d/${layout.slug}`, { timeout: 60_000 });
    } finally { await cleanup(); }
  });

  test('on a phone: the canvas takes the width, the panels are below it, and opening one leaves it be', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { layout, cleanup } = await dashboard(page);
    try {
      await openCanvas(page, layout.slug, layout.id);
      const picture = await rect(page, '[data-remote-picture]');
      // The page's width less its 16px at each side.
      expect(Math.abs(picture.width - (390 - 32))).toBeLessThan(2);
      // Smaller than on a laptop when no named screen shows it: a phone runs out of memory on a large one.
      expect(picture.width / picture.height).toBeCloseTo(1280 / 800, 2);
      const panels = await rect(page, '[data-editor-panels]');
      expect(panels.top).toBeGreaterThanOrEqual(picture.bottom);
      expect(panels.right).toBeLessThanOrEqual(390);
      // No tab label wraps; a row too narrow for them all scrolls instead (#1326).
      expect((await tabRow(page)).wrapped).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'the page itself does not scroll sideways').toBeLessThanOrEqual(0);
      for (const id of ['screen', 'look'] as const) {
        await page.locator(`[data-editor-open="${id}"]`).click();
        await expect(page.locator(`[data-editor-sheet="${id}"]`)).toBeVisible();
        expect(await rect(page, '[data-remote-picture]'), `the canvas with ${id} open`).toEqual(picture);
      }
    } finally { await cleanup(); }
  });

  /** The smallest words in each, and the shortest control in a widget's settings against Cancel's height. */
  const panelSizes = (page: Page) => page.evaluate(() => {
    const minFont = (root: Element | null) => {
      let min = Infinity;
      if (!root) return min;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!el || !n.textContent?.trim() || el.getBoundingClientRect().width === 0) continue;
        min = Math.min(min, parseFloat(getComputedStyle(el).fontSize));
      }
      return min;
    };
    const buttons = [...document.querySelectorAll('[data-widget-settings] button')].map((b) => b.getBoundingClientRect().height);
    return {
      settingsText: minFont(document.querySelector('[data-widget-settings]')),
      tabsText: minFont(document.querySelector('[data-editor-panels] nav')),
      shortestControl: Math.min(...buttons),
      shortestHide: Math.min(...[...document.querySelectorAll('[data-widget-hide]')].map((b) => Math.min(b.getBoundingClientRect().height, b.getBoundingClientRect().width))),
      cancel: document.querySelector('[data-editor-cancel]')!.getBoundingClientRect().height,
      pageOverflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });

  test("on a laptop: a selected widget's settings are in the Widgets panel at its size, and the canvas shows only the screen (#1323)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { layout, cleanup } = await dashboard(page);
    try {
      await openCanvas(page, layout.slug, layout.id);
      const frame = page.frameLocator('[data-remote-frame]');
      const picture = await rect(page, '[data-remote-picture]');
      const tasksAt = () => frame.locator('[data-editor-widget="tasks"]').evaluate((el) => el.getBoundingClientRect().toJSON() as Rect);
      const before = await tasksAt();
      await expect(page.locator('[data-editor-sheet="widgets"] [data-widget-settings-hint]')).toBeVisible();

      // With Look open, selecting the clock brings Widgets forward, with its settings.
      await page.locator('[data-editor-open="look"]').click();
      await frame.locator('[data-editor-widget="clock"]').click();
      const settings = page.locator('[data-editor-sheet="widgets"] [data-widget-settings="clock"]');
      await expect(settings).toBeVisible();
      for (const name of ['Fill', 'Outline', 'Text', 'When it shows']) {
        await expect(settings.getByRole('heading', { name })).toBeVisible();
      }
      await expect(settings.locator('[data-align-axis="x"]')).toBeVisible();

      // Nothing is drawn over the canvas and nothing on it moved: the strip
      // the settings used to be in pushed the grid down.
      await expect(frame.locator('[data-widget-settings]')).toHaveCount(0);
      await expect(frame.getByRole('button', { name: /^Fill/ })).toHaveCount(0);
      expect(await tasksAt(), 'the widgets stay where they were').toEqual(before);
      expect(await rect(page, '[data-remote-picture]')).toEqual(picture);

      // Beside the canvas, inside the panel, at the panel's own sizes.
      expect((await rect(page, '[data-widget-settings="clock"]')).left).toBeGreaterThanOrEqual(picture.right);
      const sheet = page.locator('[data-editor-sheet="widgets"]');
      expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth), 'nothing runs past the panel').toBeLessThanOrEqual(0);
      const sizes = await panelSizes(page);
      expect(sizes.settingsText, 'no word smaller than the panel tabs').toBeGreaterThanOrEqual(sizes.tabsText);
      expect(sizes.shortestControl, 'every control as tall as Cancel').toBeGreaterThanOrEqual(sizes.cancel - 0.5);
      expect(sizes.shortestHide, "each row's Hide is as big a target as Cancel").toBeGreaterThanOrEqual(sizes.cancel - 0.5);

      // A choice is kept on the widget; Close lets it go.
      await settings.getByLabel('Glass fill').click();
      await expect(settings.getByLabel('Glass fill')).toHaveAttribute('aria-pressed', 'true');
      await expect(settings.locator('[data-fill-name]')).toHaveText(/^Glass/);
      // The list comes first, its row for the selected widget marked; the settings are under it.
      const clockRow = page.locator('[data-editor-sheet="widgets"] [data-widget-row="clock"]');
      await expect(clockRow).toHaveAttribute('aria-selected', 'true');
      expect((await rect(page, '[data-widget-settings="clock"]')).top).toBeGreaterThanOrEqual((await rect(page, '[data-widget-row="clock"]')).bottom);
      await settings.getByRole('button', { name: "Close Clock's settings" }).click();
      await expect(page.locator('[data-widget-settings]')).toHaveCount(0);
      await expect(page.locator('[data-widget-settings-hint]')).toHaveText('Pick a widget above to change its fill, outline and text.');
      await expect(frame.locator('[data-editor-widget="clock"]')).not.toHaveClass(/ring-blue-500/);

      // A tap on a row in the list selects that widget, on the canvas too.
      await page.locator('[data-widget-row="tasks"]').getByRole('button', { name: 'Tasks', exact: true }).click();
      await expect(page.locator('[data-widget-row="tasks"]')).toHaveAttribute('aria-selected', 'true');
      await expect(page.locator('[data-editor-sheet="widgets"] [data-widget-settings="tasks"]')).toBeVisible();
      await expect(frame.locator('[data-editor-widget="tasks"]')).toHaveClass(/ring-blue-500/);
    } finally { await cleanup(); }
  });

  test("on a phone: a selected widget's settings are in the panel below the canvas (#1323)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { layout, cleanup } = await dashboard(page);
    try {
      await openCanvas(page, layout.slug, layout.id);
      const frame = page.frameLocator('[data-remote-frame]');
      const picture = await rect(page, '[data-remote-picture]');
      await page.locator('[data-editor-open="look"]').click();
      await frame.locator('[data-editor-widget="clock"]').click();
      await expect(page.locator('[data-editor-sheet="widgets"] [data-widget-settings="clock"]')).toBeVisible();
      // The page may scroll to the widget's buttons; the picture stays in view (#1536).
      const now = await rect(page, '[data-remote-picture]');
      expect([now.width, now.height]).toEqual([picture.width, picture.height]);
      expect(now.top).toBeGreaterThanOrEqual(0);
      const s = await rect(page, '[data-widget-settings="clock"]');
      expect(s.top).toBeGreaterThanOrEqual(now.bottom);
      expect(s.right).toBeLessThanOrEqual(390);
      const sheet = page.locator('[data-editor-sheet="widgets"]');
      expect(await sheet.evaluate((el) => el.scrollWidth - el.clientWidth), 'nothing runs past the panel').toBeLessThanOrEqual(0);
      const sizes = await panelSizes(page);
      expect(sizes.pageOverflow, 'no sideways scroll').toBeLessThanOrEqual(0);
      expect(sizes.settingsText).toBeGreaterThanOrEqual(sizes.tabsText);
      expect(sizes.shortestControl).toBeGreaterThanOrEqual(sizes.cancel - 0.5);
      expect(sizes.shortestHide, "each row's Hide is as big a target as Cancel").toBeGreaterThanOrEqual(sizes.cancel - 0.5);
    } finally { await cleanup(); }
  });

  test('another dashboard picked under Editing opens there, on the same tab (#1278, #1350)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const first = await dashboard(page);
    const second = await dashboard(page, [{ i: 'weather', x: 0, y: 0, w: 16, h: 12 }]);
    try {
      await openCanvas(page, first.layout.slug, first.layout.id);
      await page.locator('[data-editor-open="look"]').click();
      await page.locator('[data-editor-editing]').selectOption(second.layout.id);

      // The second is in the frame, being edited, with Look still open on it.
      const frame = page.frameLocator('[data-remote-frame]');
      await expect(frame.locator('[data-editor-widget="weather"]')).toBeVisible({ timeout: 90_000 });
      const panel = page.locator('[data-editor-sheet]');
      const editing = page.locator('[data-editor-editing]');
      await expect(editing).toHaveValue(second.layout.id, { timeout: 15_000 });
      await expect(panel).toHaveAttribute('data-editor-sheet', 'look');
      // And it stays there once the dashboard has loaded.
      await page.waitForTimeout(2_000);
      await expect(panel).toHaveAttribute('data-editor-sheet', 'look');
      await expect(editing).toHaveValue(second.layout.id);

      // Opened afresh, an editor starts on Widgets as ever.
      await openCanvas(page, second.layout.slug, second.layout.id, 'weather');
    } finally { await first.cleanup(); await second.cleanup(); }
  });

  test('a named screen edits itself on its own canvas, and Done brings its settings home (#1280)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { layout, cleanup } = await dashboard(page);
    // This browser is a named screen.
    const named = await page.request.post('/api/displays', { data: { name: `Hall ${Date.now()}` } });
    expect(named.ok()).toBe(true);
    const { display } = await named.json() as { display: { id: string; name: string } };
    try {
      await page.goto(`/d/${layout.slug}`);
      await expect.poll(
        // The page reloads itself once it knows its screen; a read during that is a miss, not an error.
        () => page.evaluate(() => JSON.parse(localStorage.getItem('prism:display-sync-base') ?? 'null')?.displayId ?? null).catch(() => null),
        { timeout: 60_000 },
      ).toBe(display.id);
      // The reload can still be under way: a read it cuts off is tried again.
      let before: string | null = null;
      for (let tries = 0; ; tries++) {
        try {
          before = await page.evaluate(() => localStorage.getItem('prism-perf-mode'));
          break;
        } catch (err) {
          if (tries >= 4 || !String(err).includes('Execution context was destroyed')) throw err;
          await page.waitForLoadState('load');
        }
      }

      // Edit opens its own editor on the canvas, on the dashboard it was showing.
      await page.goto(`/d/${layout.slug}?edit=1`);
      await page.waitForURL((u) => u.pathname === `/screens/${display.id}`, { timeout: 60_000 });
      await expect(page.locator('h1')).toHaveText(`Editing ${display.name}`);
      const frame = page.frameLocator('[data-remote-frame]');
      await expect(frame.locator('[data-editor-widget="clock"]')).toBeVisible({ timeout: 90_000 });
      await expect(page.locator('[data-remote-edit-root] [data-editor-panels]')).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('[data-editor-bar]:not([data-editor-panels])')).toHaveCount(0);

      // It is not told it is being edited from elsewhere, and is not reloaded
      // under the editing: still the same page after a beat.
      await page.evaluate(() => { (window as unknown as { stillHere: boolean }).stillHere = true; });
      await page.waitForTimeout(7_000);
      await expect(page.locator('[data-remote-editing-note]')).toHaveCount(0);
      expect(await page.evaluate(() => (window as unknown as { stillHere?: boolean }).stillHere)).toBe(true);

      // One of its own settings, then Done: back on its dashboard, with it.
      const choice = before === 'minimal' ? 'reduced' : 'minimal';
      // The screen's own options are under Screen > Advanced (#1349).
      await page.locator('[data-editor-open="screen"]').click();
      await page.locator('[data-editor-sheet="screen"]').getByRole('button', { name: /^Advanced: orientation/ }).click();
      await page.locator('[data-editor-sheet="screen"]').getByLabel('Performance').selectOption(choice);
      await page.locator('[data-editor-done]').click();
      // Back showing dashboards (a switch of its own may move it on from this one).
      await page.waitForURL((u) => u.pathname === '/' || u.pathname.startsWith('/d/'), { timeout: 60_000 });
      await expect(page.locator('[data-remote-frame]')).toHaveCount(0);
      await expect.poll(() => page.evaluate(() => localStorage.getItem('prism-perf-mode')), { timeout: 30_000 }).toBe(choice);
      expect((await (await page.request.get('/api/displays')).json()).displays
        .find((d: { id: string }) => d.id === display.id)?.settings?.['prism-perf-mode']).toBe(choice);

      // Its row in Settings > Screens opens the same editor.
      await page.request.post('/api/auth/verify-pin', { data: { userId: getSeededParentId(), pin: PIN } });
      await page.goto('/settings?section=displays');
      const row = page.getByTestId('display-row').filter({ hasText: display.name });
      await row.getByRole('link', { name: 'Edit' }).click();
      await page.waitForURL((u) => u.pathname === `/screens/${display.id}`, { timeout: 60_000 });
    } finally {
      await page.request.delete(`/api/displays/${display.id}`);
      await cleanup();
    }
  });

  /** The editor's tabs, in order. */
  const tabSet = (page: Page) => page.locator('[data-editor-open]').evaluateAll((tabs) => tabs.map((t) => t.getAttribute('data-editor-open')));

  test('the header holds the screen, Editing and the dashboard menu; three tabs, Screen | Widgets | Look (#1350)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { layout, cleanup } = await dashboard(page);
    try {
      await openCanvas(page, layout.slug, layout.id);

      // The header is drawn in the page's header, above the canvas, and the
      // plain title gives way to it.
      const header = page.locator('[data-canvas-header] [data-editor-header]');
      await expect(header).toBeVisible();
      const headerBox = await rect(page, '[data-canvas-header] [data-editor-header]');
      const picture = await rect(page, '[data-remote-picture]');
      expect(headerBox.bottom, 'the header is above the canvas').toBeLessThanOrEqual(picture.top);
      expect((await rect(page, '[data-canvas-title]')).width, 'the title is for screen readers only').toBeLessThanOrEqual(1);
      await expect(header.getByLabel('Editing')).toHaveValue(layout.id);
      // A device nobody named: the screen drop-down says so, and its Screen tab stays.
      // (A fresh install has no named screen to pick, so it is said in words.)
      await expect(header.locator('[data-screen-pick] option:checked, [data-screen-unnamed]')).toHaveText('Not named yet');
      expect(await tabSet(page)).toEqual(['screen', 'widgets', 'look']);

      // The menu: the dashboard's jobs, in order, in the window; Esc closes it.
      await header.getByRole('button', { name: 'Dashboard jobs' }).click();
      const menu = page.locator('[data-dashboard-menu]');
      await expect(menu).toBeVisible();
      // Add Glance is there only on an install with no Glance yet.
      const jobs = (await menu.getByRole('menuitem').allTextContents()).filter((t) => t !== 'Add Glance');
      // Which one new and unnamed screens show is in Settings > Screens (#1351).
      expect(jobs).toEqual([
        'New dashboard', 'Make a copy', 'Rename', 'Export', 'Import', 'Share to the gallery', 'Reset', 'Delete',
      ]);
      const m = await rect(page, '[data-dashboard-menu]');
      expect(m.right).toBeLessThanOrEqual(1440);
      expect(m.bottom).toBeLessThanOrEqual(900);
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
      // A job opens its own dialog: Rename, with the name.
      await header.getByRole('button', { name: 'Dashboard jobs' }).click();
      await menu.getByRole('menuitem', { name: 'Rename' }).click();
      await expect(menu).toHaveCount(0);
      await expect(page.getByText('Rename Dashboard')).toBeVisible();
      await expect.poll(() => page.evaluate(() => (document.activeElement as HTMLInputElement | null)?.value)).toMatch(/^Canvas /);
      await page.getByText('Rename Dashboard').locator('..').getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(page.getByText('Rename Dashboard')).toHaveCount(0);

      // Look: the text size, shown on the canvas at once, before Done.
      await page.locator('[data-editor-open="look"]').click();
      const look = page.locator('[data-editor-sheet="look"]');
      await expect(look.locator('[data-editor-scope]')).toHaveText(/ · Every screen that shows it$/);
      const frame = page.frameLocator('[data-remote-frame]');
      const clockHeight = () => frame.locator('[data-editor-widget="clock"]').evaluate((el) => el.getBoundingClientRect().height);
      const zoomOf = () => frame.locator('[data-editor-widget="clock"]').evaluate((el) => {
        let z = 1;
        for (let n: Element | null = el; n; n = n.parentElement) z *= Number(getComputedStyle(n).zoom || 1);
        return z;
      });
      expect(await zoomOf()).toBe(1);
      await look.getByLabel('Text size').selectOption('150');
      await expect.poll(zoomOf).toBe(1.5);
      expect(await clockHeight()).toBeGreaterThan(0);
      await expect(page.locator('[data-editor-open="look"] [aria-label="unsaved changes"]')).toBeVisible();
      // Nothing is saved before Done.
      expect((await (await page.request.get(`/api/layouts/${layout.id}`)).json()).fontScale ?? null).toBeNull();
      await page.locator('[data-editor-cancel]').click();
      await page.waitForURL((u) => u.pathname === `/d/${layout.slug}`, { timeout: 60_000 });
    } finally { await cleanup(); }
  });

  test('the canvas pills are a preview, a Look pick shows at once, and Done on an unnamed device says Saved (#1528)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { layout, cleanup } = await dashboard(page);
    try {
      await openCanvas(page, layout.slug, layout.id);

      // The pills say they are a preview. In use has no Day | Night (it
      // changes nothing there); Idle has; and both start the same each time.
      const toggles = page.locator('[data-canvas-toggles]');
      await expect(toggles.locator('[data-canvas-preview-heading]')).toHaveText('Preview');
      await expect(toggles.locator('[data-canvas-pick="in-use"]')).toHaveAttribute('aria-pressed', 'true');
      await expect(toggles.locator('[data-canvas-toggle="time"]')).toHaveCount(0);
      await toggles.locator('[data-canvas-pick="idle"]').click();
      await expect(toggles.locator('[data-canvas-pick="day"]')).toHaveAttribute('aria-pressed', 'true');
      await toggles.locator('[data-canvas-pick="in-use"]').click();
      // The link goes to the real setting, on the Screen tab.
      await toggles.locator('[data-canvas-screen-link]').click();
      await expect(page.locator('[data-editor-sheet="screen"]')).toBeVisible();

      // Look > All widgets: a fill shows on every widget the moment it is
      // picked, with no other press.
      const frame = page.frameLocator('[data-remote-frame]');
      const fills = () => frame.locator('[data-editor-widget] [data-editor-content] > div > div')
        .evaluateAll((els) => els.map((el) => `${getComputedStyle(el).backgroundColor} ${el.className}`));
      const before = await fills();
      expect(before.length, 'premise: both widgets drawn').toBe(2);
      await page.locator('[data-editor-open="look"]').click();
      const look = page.locator('[data-editor-sheet="look"]');
      await expect(look.getByRole('button', { name: /to all widgets$/ })).toHaveCount(0);
      await look.getByLabel('Fill for all widgets').selectOption({ label: 'Glass' });
      await expect.poll(async () => (await fills()).every((c, n) => c !== before[n])).toBe(true);

      // Done on a device nobody named: the dashboard, and the word Saved.
      await page.locator('[data-editor-done]').click();
      await page.waitForURL((u) => u.pathname === `/d/${layout.slug}`, { timeout: 60_000 });
      await expect(page.locator('[data-toast-text]').filter({ hasText: 'Saved' })).toBeVisible({ timeout: 15_000 });
      const saved = (await (await page.request.get(`/api/layouts/${layout.id}`)).json()) as { widgets: Array<{ backgroundColor?: string }> };
      expect(saved.widgets.every((w) => w.backgroundColor === 'glass')).toBe(true);
    } finally { await cleanup(); }
  });

  test('on a device with no name the Screen tab edits New and unnamed screens, and Done saves it for the household (#1527)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { layout, cleanup } = await dashboard(page);
    const settings = async () => (await (await page.request.get('/api/settings')).json()).settings as Record<string, unknown>;
    const before = (await settings()).screenStartingDay ?? null;
    try {
      await openCanvas(page, layout.slug, layout.id);
      await page.locator('[data-editor-open="screen"]').click();
      const sheet = page.locator('[data-editor-sheet="screen"]');
      await expect(sheet.locator('[data-screen-scope]')).toHaveText('New and unnamed screens');
      await expect(sheet.locator('[data-unnamed-day-note]')).toBeVisible();
      // By day the dashboard, at night the screen off: unlike any seeded day.
      await sheet.getByLabel('By day it shows').selectOption({ label: 'The dashboard, quieter' });
      await sheet.getByLabel('At night it shows').selectOption({ label: 'Screen off' });
      await page.locator('[data-editor-done]').click();
      await page.waitForURL((u) => u.pathname === `/d/${layout.slug}`, { timeout: 60_000 });
      // The household's day, as Settings > Screens reads it; no copy in this browser.
      await expect.poll(async () => ((await settings()).screenStartingDay as { night?: string } | undefined)?.night, { timeout: 30_000 }).toBe('off');
      expect(await page.evaluate(() => localStorage.getItem('prism-screen-day'))).toBeNull();
      await page.request.post('/api/auth/verify-pin', { data: { userId: getSeededParentId(), pin: PIN } });
      await page.goto('/settings?section=displays');
      await expect(page.locator('[data-new-screens-idle="night"]')).toHaveValue('off', { timeout: 30_000 });
    } finally {
      if (before !== null) await page.request.patch('/api/settings', { data: { key: 'screenStartingDay', value: before } });
      await cleanup();
    }
  });

  test('on a phone: the picture stays pinned, and buttons in the list move and size a widget (#1536)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // Enough widgets that the last row starts out of view.
    const { layout, cleanup } = await dashboard(page, [
      { i: 'clock', x: 0, y: 0, w: 12, h: 9 },
      { i: 'weather', x: 12, y: 0, w: 12, h: 9 },
      { i: 'calendar', x: 24, y: 0, w: 24, h: 18 },
      { i: 'chores', x: 0, y: 9, w: 12, h: 9 },
      { i: 'tasks', x: 12, y: 9, w: 12, h: 9 },
    ]);
    try {
      await openCanvas(page, layout.slug, layout.id);
      const frame = page.frameLocator('[data-remote-frame]');
      /** The picture, the open buttons, and what is on top at each button's middle. */
      const inView = async (what: string) => {
        const seen = await page.evaluate(() => {
          const box = (el: Element) => el.getBoundingClientRect().toJSON() as { left: number; top: number; right: number; bottom: number; width: number; height: number };
          return {
            picture: box(document.querySelector('[data-remote-picture]')!),
            buttons: [...document.querySelectorAll('[data-nudge]')].map((b) => {
              const r = box(b);
              const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
              return { ...r, id: b.getAttribute('data-nudge'), clear: !!hit && b.contains(hit) };
            }),
          };
        });
        expect(seen.picture.top, `${what}: the picture is in view`).toBeGreaterThanOrEqual(0);
        expect(seen.picture.height, `${what}: about 30% of the height at most`).toBeLessThanOrEqual(844 * 0.3 + 1);
        expect(seen.buttons.map((b) => b.id).sort()).toEqual(['down', 'left', 'narrower', 'right', 'shorter', 'taller', 'up', 'wider']);
        for (const b of seen.buttons) {
          expect(b.top, `${what}: ${b.id} is under the picture`).toBeGreaterThanOrEqual(seen.picture.bottom);
          expect(b.bottom, `${what}: ${b.id} is above the bottom`).toBeLessThanOrEqual(844);
          expect(b.right).toBeLessThanOrEqual(390);
          expect(Math.min(b.width, b.height), `${what}: ${b.id} is big enough to tap`).toBeGreaterThanOrEqual(44);
        }
      };

      // Every row, the last one down the page too.
      for (const id of ['clock', 'weather', 'calendar', 'chores', 'tasks']) {
        await page.locator(`[data-widget-row="${id}"] button`).first().click();
        await expect(page.locator(`[data-widget-row="${id}"] [data-nudge-pad]`)).toBeVisible();
        await expect(page.locator('[data-nudge-pad]')).toHaveCount(1);
        await inView(id);
      }
      // The coloured name is a thin pill, in a target still big enough to tap.
      const names = await page.evaluate(() => [...document.querySelectorAll('[data-widget-pill]')].map((p) => [
        p.getBoundingClientRect().height, p.closest('button')!.getBoundingClientRect().height,
      ]));
      expect(names).toHaveLength(5);
      for (const [pill, target] of names) {
        expect(pill!).toBeLessThanOrEqual(36);
        expect(target!).toBeGreaterThanOrEqual(44);
      }

      // One press is one cell of the grid, on the picture.
      const tasks = frame.locator('[data-editor-widget="tasks"]');
      const cells = () => tasks.evaluate((el) => [getComputedStyle(el).gridColumn, getComputedStyle(el).gridRow].join(' | '));
      expect(await cells()).toBe('13 / span 12 | 10 / span 9');
      // Not every phone browser makes up for lines that appear above what is
      // on screen, so this one does not either.
      await page.addStyleTag({ content: '* { overflow-anchor: none !important; }' });
      // The buttons stay where they are, also when the move makes an overlap
      // and the lines above the list that name it appear.
      const press = async (id: string) => {
        const top = async () => (await rect(page, `[data-nudge="${id}"]`)).top;
        const was = await top();
        const now = await cells();
        await page.locator(`[data-nudge="${id}"]`).click();
        await expect.poll(cells).not.toBe(now);
        expect(Math.abs(await top() - was), `${id} stays under the finger`).toBeLessThanOrEqual(1);
      };
      await press('down');
      await press('left');
      await press('taller');
      await press('narrower');
      await expect.poll(cells).toBe('12 / span 11 | 11 / span 10');
      await expect(page.locator('[data-canvas-overlap]')).toBeVisible();

      // The picture is not dragged on: a swipe across a widget moves nothing.
      const at = await rect(page, '[data-remote-picture]');
      const x = at.left + at.width * (18 / 48);
      const y = at.top + at.height * (14 / 27);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 60, y + 30, { steps: 6 });
      await page.mouse.up();
      expect(await cells()).toBe('12 / span 11 | 11 / span 10');

      // The other settings are one tap away, still under the picture. (The
      // mouse let go over empty canvas, which lets the widget go: pick it again.)
      await page.locator('[data-widget-row="tasks"] button').first().click();
      await page.locator('[data-nudge-settings]').click();
      const settings = await rect(page, '[data-widget-settings="tasks"]');
      expect(settings.top).toBeGreaterThanOrEqual((await rect(page, '[data-remote-picture]')).bottom);
      expect(settings.top).toBeLessThan(844 / 2);
    } finally { await cleanup(); }
  });

  test("on a phone: a screen's picture is light, with small photos, one at a time, and no blur or zoom (#1557)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    // Two wallpaper photos that change every 2 seconds, behind glass cards.
    const asked: string[] = [];
    const photo = (id: string) => ({ id, filename: `${id}.webp`, originalFilename: `${id}.webp`, mimeType: 'image/webp', width: 1920, height: 1280, orientation: 'landscape', usage: 'wallpaper,screensaver', favorite: false });
    await page.route('**/api/photos?*', (route) => route.fulfill({ json: { photos: [photo('light-a'), photo('light-b')], total: 2 } }));
    await page.route('**/api/photos/light-*/file*', (route) => {
      const url = new URL(route.request().url());
      asked.push(url.pathname + url.search);
      return route.fulfill({ path: 'public/scenery/valley.webp', contentType: 'image/webp' });
    });
    const glass = [
      { i: 'clock', x: 0, y: 0, w: 24, h: 27, backgroundColor: 'glass' },
      { i: 'tasks', x: 24, y: 0, w: 24, h: 27, backgroundColor: 'glass' },
    ];
    const { layout, cleanup } = await dashboard(page, glass);
    const named = await page.request.post('/api/displays', { data: { name: `Light ${Date.now()}` } });
    const { display } = await named.json() as { display: { id: string } };
    // The phone is not that screen: naming it here made it so.
    await page.context().clearCookies({ name: /^prism_display/ });
    try {
      const set = await page.request.patch(`/api/displays/${display.id}`, { data: { dashboardId: layout.id, settings: { 'prism-wallpaper-interval': '2', 'prism-perf-mode': 'full' } } });
      expect(set.ok()).toBe(true);
      await page.goto(`/screens/${display.id}?dashboard=${layout.id}`);
      const frame = page.frameLocator('[data-remote-frame]');
      await expect(frame.locator('[data-editor-widget="tasks"]')).toBeVisible({ timeout: 60_000 });
      await expect(frame.locator('[data-photo-layer="front"]')).toBeVisible({ timeout: 30_000 });
      // Past two changes of photo, had they come.
      await page.waitForTimeout(5_000);
      const drawn = await frame.locator('html').evaluate((html) => ({
        blurred: [...html.ownerDocument.querySelectorAll('.widget-cell, .widget-cell *, [data-editor-widget], [data-editor-widget] *')]
          .filter((el) => (getComputedStyle(el).backdropFilter || 'none') !== 'none').length,
        zooming: html.ownerDocument.querySelectorAll('[data-photo-layer][data-zoom="on"]').length,
      }));
      expect(drawn).toEqual({ blurred: 0, zooming: 0 });
      expect([...new Set(asked)], 'one photo, in its small size').toHaveLength(1);
      expect(asked[0]).toMatch(/\?preview=1$/);
      // The screen's own performance setting is not what changed.
      await page.locator('[data-editor-cancel]').click();
      await page.waitForURL((u) => u.pathname === '/settings', { timeout: 60_000 });
      const { displays } = await (await page.request.get('/api/displays')).json() as { displays: { id: string; settings: Record<string, string> }[] };
      expect(displays.find((d) => d.id === display.id)?.settings['prism-perf-mode']).toBe('full');
    } finally {
      await page.request.delete(`/api/displays/${display.id}`);
      await cleanup();
    }
  });

  test('on a full dashboard a new widget lands inside the screen, selected, and the list closes (#1520)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    // The screen (48 by 27) is full but for a 24 by 9 gap at the bottom right.
    const { layout, cleanup } = await dashboard(page, [
      { i: 'tasks', x: 0, y: 0, w: 24, h: 27 },
      { i: 'clock', x: 24, y: 0, w: 24, h: 18 },
    ]);
    try {
      await openCanvas(page, layout.slug, layout.id);
      const frame = page.frameLocator('[data-remote-frame]');
      const sheet = page.locator('[data-editor-sheet="widgets"]');
      await sheet.locator('[data-add-widget]').click();
      await sheet.locator('[data-add-widget-pick="calendar"]').click();

      // The list closes; Calendar is selected, here and on the canvas, its settings open.
      await expect(sheet.locator('[data-add-widget-list]')).toHaveCount(0);
      await expect(sheet.locator('[data-widget-settings="calendar"]')).toBeVisible();
      const added = frame.locator('[data-editor-widget="calendar"]');
      await expect(added).toHaveClass(/ring-blue-500/);

      // Wholly inside the screen the frame draws, and on top of nothing.
      const [w, h] = await frameSize(page);
      const box = await added.evaluate((el) => el.getBoundingClientRect().toJSON() as Rect);
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(w!);
      expect(box.bottom, 'above the bottom of the screen').toBeLessThanOrEqual(h!);
      await expect(frame.locator('[data-editor-overlap]')).toHaveCount(0);
      await expect(page.locator('[data-canvas-overlap]')).toHaveCount(0);
    } finally { await cleanup(); }
  });

  test('Done asks first when a widget runs past the bottom of the screen, and names it (#1520)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { layout, cleanup } = await dashboard(page, [
      { i: 'clock', x: 0, y: 0, w: 16, h: 12 },
      { i: 'tasks', x: 16, y: 20, w: 16, h: 12 },
    ]);
    try {
      await openCanvas(page, layout.slug, layout.id);
      await page.locator('[data-editor-done]').click();
      const ask = page.getByRole('alertdialog');
      await expect(ask).toContainText('Tasks is past the bottom of the screen');
      await ask.getByRole('button', { name: 'Cancel' }).click();
      // Still arranging.
      expect(new URL(page.url()).pathname).toBe(`/edit/${layout.id}`);
      await expect(page.locator('[data-editor-done]')).toBeVisible();
    } finally { await cleanup(); }
  });

  test('the back link asks first when there are changes not saved (#1527)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { layout, cleanup } = await dashboard(page);
    try {
      await openCanvas(page, layout.slug, layout.id);
      await page.locator('[data-editor-open="look"]').click();
      await page.locator('[data-editor-sheet="look"]').getByLabel('Text size').selectOption('150');
      await page.locator('[data-editor-back]').click();
      const prompt = page.locator('[data-switch-prompt]');
      await expect(prompt).toBeVisible();
      await prompt.getByRole('button', { name: 'Stay' }).click();
      await expect(prompt).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe(`/edit/${layout.id}`);
      // Discard leaves without it.
      await page.locator('[data-editor-back]').click();
      await prompt.getByRole('button', { name: 'Discard' }).click();
      await page.waitForURL((u) => u.pathname === `/d/${layout.slug}`, { timeout: 60_000 });
      expect((await (await page.request.get(`/api/layouts/${layout.id}`)).json()).fontScale ?? null).toBeNull();
    } finally { await cleanup(); }
  });

  test('a dashboard two screens show names both under Editing and in Saved (#1527)', async ({ page, browser }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { layout, cleanup } = await dashboard(page);
    // Two screens named from another browser, so this one stays unnamed.
    const ids: string[] = [];
    const stamp = Date.now();
    const names = [`Den ${stamp}`, `Hall ${stamp}`];
    try {
      for (const name of names) {
        // Each POST names the browser that sends it; a fresh one for each.
        const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
        await ctx.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } });
        const res = await ctx.request.post('/api/displays', { data: { name } });
        expect(res.ok()).toBe(true);
        const { display } = await res.json() as { display: { id: string } };
        ids.push(display.id);
        expect((await page.request.patch(`/api/displays/${display.id}`, { data: { dashboardId: layout.id } })).ok()).toBe(true);
        await ctx.close();
      }
      await openCanvas(page, layout.slug, layout.id);
      await expect(page.locator('[data-editor-header] [data-editing-shown-on]')).toHaveText(new RegExp(`is shown on: (${names[0]}, ${names[1]}|${names[1]}, ${names[0]})$`));
      await page.locator('[data-editor-open="look"]').click();
      await page.locator('[data-editor-sheet="look"]').getByLabel('Text size').selectOption('150');
      await page.locator('[data-editor-done]').click();
      await page.waitForURL((u) => u.pathname === `/d/${layout.slug}`, { timeout: 60_000 });
      const toast = page.locator('[data-toast-text]').filter({ hasText: /^Saved\. / });
      await expect(toast).toBeVisible({ timeout: 15_000 });
      for (const name of names) await expect(toast).toContainText(name);
      await expect(toast).toContainText('show the change.');
    } finally {
      for (const id of ids) await page.request.delete(`/api/displays/${id}`);
      await cleanup();
    }
  });

  test('a named device editing a dashboard with no screen has no Screen tab; its own screen\'s editor has (#1350)', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { layout, cleanup } = await dashboard(page);
    const named = await page.request.post('/api/displays', { data: { name: `Den ${Date.now()}` } });
    expect(named.ok()).toBe(true);
    const { display } = await named.json() as { display: { id: string; name: string } };
    try {
      await page.goto(`/d/${layout.slug}`);
      await expect.poll(
        // The page reloads itself once it knows its screen; a read during that is a miss, not an error.
        () => page.evaluate(() => JSON.parse(localStorage.getItem('prism:display-sync-base') ?? 'null')?.displayId ?? null).catch(() => null),
        { timeout: 60_000 },
      ).toBe(display.id);

      // The dashboard on its own: no screen, so no Screen tab.
      await page.goto(`/edit/${layout.id}`);
      const frame = page.frameLocator('[data-remote-frame]');
      await expect(frame.locator('[data-editor-widget="clock"]')).toBeVisible({ timeout: 90_000 });
      await expect(page.locator('[data-editor-header] [data-screen-pick] option:checked')).toHaveText('No screen');
      expect(await tabSet(page)).toEqual(['widgets', 'look']);

      // Its own screen's editor names it in the header, with all three tabs.
      await page.goto(`/screens/${display.id}?dashboard=${layout.id}`);
      await expect(frame.locator('[data-editor-widget="clock"]')).toBeVisible({ timeout: 90_000 });
      await expect(page.locator('[data-editor-header] [data-screen-pick] option:checked')).toHaveText(`${display.name} screen`);
      await expect(page.locator('[data-editor-header] [data-screen-rename]')).toBeVisible();
      expect(await tabSet(page)).toEqual(['screen', 'widgets', 'look']);
      await page.locator('[data-editor-open="screen"]').click();
      await expect(page.locator('[data-editor-sheet="screen"] [data-screen-scope]')).toHaveText(`${display.name} · This screen`);
    } finally {
      await page.request.delete(`/api/displays/${display.id}`);
      await cleanup();
    }
  });
});
