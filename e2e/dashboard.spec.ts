import { test, expect } from '@playwright/test';
import { openDock } from './helpers/dock';
import { loginViaAPI, logout, getFirstParent, getSeededParentId, FamilyMember } from './helpers/auth';
import { resetAll } from './helpers/reset';
import { waitForQuiet } from './helpers/network';
import { DEFAULT_TEMPLATE } from '../src/lib/constants/layoutTemplates';

test.describe('Dashboard', () => {
  let parent: FamilyMember;

  test.beforeAll(async ({ browser }) => {
    resetAll();
    const page = await browser.newPage();
    parent = await getFirstParent(page);
    await page.close();
  });

  test.beforeEach(async ({ page }) => {
    await loginViaAPI(page, parent.name);
  });

  test.afterEach(async ({ page }) => {
    await logout(page);
  });

  // #1004: what is finished takes less room. The chores list is stubbed so
  // the measurement does not depend on the seed or the date.
  test('a chore ticked today is a slim line after the open ones, and a finished list says All done today', async ({ page }) => {
    const base = { category: 'other', frequency: 'daily', enabled: true, requiresApproval: false, pointValue: 0, createdAt: '2026-01-01T00:00:00Z' };
    const open = { ...base, id: 'e2e-open', title: 'Empty the bins', nextDue: '2020-01-01' };
    const done = { ...base, id: 'e2e-done', title: 'Water the plants', nextDue: '2099-01-01', lastCompleted: new Date().toISOString() };
    let chores: object[] = [done, open];
    await page.route('**/api/chores?*', (route) => route.fulfill({ json: { chores } }));
    await page.route('**/api/chores', (route) => route.request().method() === 'GET' ? route.fulfill({ json: { chores } }) : route.continue());

    await page.goto('/');
    await waitForQuiet(page);
    const widget = page.locator('.widget-cell[data-widget="chores"]');
    const openRow = widget.getByRole('button', { name: 'Complete Empty the bins' });
    const doneRow = widget.locator('[data-chore-finished="e2e-done"]');
    await expect(openRow).toBeVisible({ timeout: 10000 });
    await expect(doneRow).toBeVisible();

    const openBox = await openRow.evaluate((el) => el.getBoundingClientRect().toJSON());
    const doneBox = await doneRow.evaluate((el) => el.getBoundingClientRect().toJSON());
    expect(doneBox.height).toBeLessThan(openBox.height);
    expect(doneBox.top).toBeGreaterThanOrEqual(openBox.bottom);
    const fontSize = (l: typeof openRow) =>
      l.evaluate((el) => parseFloat(getComputedStyle(el.querySelector('span:not([aria-hidden])') ?? el).fontSize));
    const openSize = await fontSize(openRow);
    const doneSize = await fontSize(doneRow);
    expect(doneSize).toBeLessThan(openSize);
    expect(await widget.locator('.line-through').count()).toBe(0);

    // Everything done: one line, no struck-through rows.
    chores = [done];
    await page.reload();
    await waitForQuiet(page);
    await expect(widget.getByText('All done today')).toBeVisible({ timeout: 10000 });
    expect(await widget.getByRole('button', { name: /^Complete / }).count()).toBe(0);
    expect(await widget.locator('.line-through').count()).toBe(0);
  });

  test('dashboard renders widgets after login', async ({ page }) => {
    await page.goto('/');
    await waitForQuiet(page);

    // The main content area should be present
    await expect(page.locator('main').first()).toBeVisible();

    // CSS Grid dashboard renders widget cells with data-widget attribute
    const widgets = page.locator('[data-widget]');
    await expect(widgets.first()).toBeVisible({ timeout: 10000 });
    expect(await widgets.count()).toBeGreaterThan(0);
  });

  test('the dock and its More reach each page', async ({ page }) => {
    // Three pages, each compiled on first visit by the dev server.
    test.setTimeout(180_000);
    await page.goto('/');
    await waitForQuiet(page);

    // A page is on the dock, or under More > Pages; which is a setting. On a
    // dashboard the dock links stay inside it (/d/<slug>/calendar).
    const go = async (href: string) => {
      await expect(page.locator('nav[data-dock] [data-dock-more]')).toBeVisible({ timeout: 30_000 });
      const onDock = page.locator(`nav[data-dock] a[data-dock-item="${href}"]`);
      if (await onDock.count()) {
        await onDock.click();
      } else {
        await page.locator('nav[data-dock] [data-dock-more]').click();
        await page.locator(`[data-dock-more-panel] a[data-dock-item="${href}"]`).click();
      }
      // A first visit compiles the page on the dev server.
      await expect(page).toHaveURL(new RegExp(`${href}$`), { timeout: 45_000 });
    };

    await go('/calendar');
    await go('/tasks');
    await go('/shopping');
  });

  test('direct URL routing works for feature pages', async ({ page }) => {
    await page.goto('/chores');
    await waitForQuiet(page);

    await expect(page).toHaveURL(/\/chores/);
    await expect(page.locator('main').first()).toBeVisible();
  });

  test('dashboard home link returns to dashboard', async ({ page }) => {
    await page.goto('/tasks');
    await waitForQuiet(page);

    // Click the logo/home link
    await page.click('a[href="/"]');
    await expect(page).toHaveURL(/\/$/);
  });
});

/**
 * Outline None on the wall (#1339): every card draws a border from the
 * theme's border width, and that border is the outline people see on each
 * widget. A widget set to None, as Apply to all widgets sets every one, draws
 * none, whatever width the theme gives its cards.
 */
test.describe('widget Outline: None on a dashboard', () => {
  test.skip(process.env.E2E_HAS_TEST_DB !== '1', 'needs the seeded test database');
  test.setTimeout(90_000);

  test('a card set to None draws no border, with the theme border at 2px', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: process.env.E2E_PIN || '1234' } })).ok()).toBe(true);
    const widgets = [
      { i: 'messages', x: 0, y: 0, w: 16, h: 12, visible: true, outlineColor: 'transparent' },
      { i: 'tasks', x: 20, y: 0, w: 16, h: 12, visible: true },
    ];
    const layout = await (await page.request.post('/api/layouts', { data: { name: `Outline ${Date.now()}`, widgets } })).json();
    try {
      await page.goto(`/d/${layout.slug}`);
      const card = (id: string) => `.widget-cell[data-widget="${id}"] [class*="bg-card"].border-border`;
      await page.locator(card('messages')).first().waitFor({ timeout: 60_000 });
      await page.locator(card('tasks')).first().waitFor({ timeout: 60_000 });
      // A theme with a heavier border than most ship.
      await page.evaluate(() => document.documentElement.style.setProperty('--border-width', '2px'));
      const border = (id: string) => page.locator(card(id)).first().evaluate((el) => {
        const s = getComputedStyle(el);
        const alpha = (c: string) => {
          const m = c.match(/rgba?\(([^)]+)\)/);
          if (!m) return 1;
          const parts = m[1]!.split(/[\s,/]+/).filter(Boolean);
          return parts.length > 3 ? Number(parts[3]) : 1;
        };
        return { width: s.borderTopWidth, alpha: alpha(s.borderTopColor), shadow: s.boxShadow };
      });
      const shown = await border('tasks');
      expect(shown, 'precondition: a default card draws the theme border').toMatchObject({ width: '2px' });
      expect(shown.alpha, 'precondition: a default card draws the theme border').toBeGreaterThan(0);
      const none = await border('messages');
      expect(none.alpha, 'Outline None: no border is drawn').toBe(0);
      expect(none.shadow).toBe('none');
    } finally {
      await page.request.delete(`/api/layouts/${layout.id}`);
    }
  });
});

/**
 * #1446: on the wall nothing shows at rest. A tap brings the Menu tab up from
 * the bottom edge and presses nothing; the tab goes after a few quiet seconds;
 * a tap on the tab, or a pull up, opens the dock as a drawer from the edge.
 * Measured at the wall's size, by touch.
 */
test.describe('the wall\'s Menu tab and dock drawer, by touch, at the wall\'s size', () => {
  test.skip(process.env.E2E_HAS_TEST_DB !== '1', 'needs the seeded test database');
  test.setTimeout(90_000);
  test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: true });

  test('a tap shows the tab and presses nothing; the tab opens the dock; both go when quiet', async ({ page }) => {
    await page.addInitScript(() => window.localStorage.setItem('prism:auto-hide-ui', 'true'));
    await page.clock.install();
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: process.env.E2E_PIN || '1234' } })).ok(), 'precondition: login must succeed').toBe(true);
    const layout = await (await page.request.post('/api/layouts', { data: { name: `Menu tab ${Date.now()}`, widgets: DEFAULT_TEMPLATE.widgets } })).json() as { id: string; slug: string };
    const tab = page.locator('[data-dock-menu]');
    const dock = page.locator('nav[data-dock]');
    const rect = (sel: string) => page.locator(sel).evaluate((el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; });
    // The CSS slide runs on real time, not the installed clock.
    const settled = (sel: string, test: (r: { top: number; bottom: number }) => boolean) => expect.poll(async () => test(await rect(sel)), { timeout: 5_000 }).toBe(true);
    try {
      await page.goto(`/d/${layout.slug}`);
      const add = page.getByRole('button', { name: 'Add task' }).first();
      await add.waitFor({ timeout: 60_000 });

      // At rest: no tab on screen, and no dock.
      await expect(tab).toBeHidden();
      await settled('[data-dock-menu-tab]', (r) => r.top >= 1080);
      await expect(dock).toHaveAttribute('aria-hidden', 'true');

      // A tap on a control brings the tab and does not press the control.
      await add.tap();
      await expect(tab).toBeVisible();
      await settled('[data-dock-menu-tab]', (r) => Math.abs(r.bottom - 1080) <= 1 && r.top < 1080);
      await expect(page.getByRole('dialog'), 'the tap pressed nothing').toHaveCount(0);
      await expect(dock).toHaveAttribute('aria-hidden', 'true');

      // Quiet: the tab goes again.
      await page.clock.runFor(9_000);
      await expect(tab).toBeHidden();

      // A tap on the tab opens the dock as a drawer from the bottom edge...
      await page.touchscreen.tap(960, 540);
      await expect(tab).toBeVisible();
      await tab.tap();
      await expect(dock).not.toHaveAttribute('aria-hidden', 'true');
      await settled('nav[data-dock]', (r) => r.bottom <= 1080 && r.top > 900);
      // ...that slides away after ten quiet seconds, back to rest.
      await page.clock.runFor(11_000);
      await expect(dock).toHaveAttribute('aria-hidden', 'true');
      await settled('nav[data-dock]', (r) => r.top >= 1080);
      await expect(tab).toBeHidden();

      // Pulling the tab up opens the dock too.
      await page.touchscreen.tap(960, 540);
      await expect(tab).toBeVisible();
      const box = (await tab.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y - 40, { steps: 4 });
      await page.mouse.up();
      await expect(dock).not.toHaveAttribute('aria-hidden', 'true');
    } finally {
      await page.request.delete(`/api/layouts/${layout.id}`);
    }
  });
});

/**
 * #1441: on a dashboard, a tap on More > This screen > Idle now goes idle,
 * with More and the dock gone, and the screen stays idle. More used to stay
 * open over the idle scene, so the tap looked like it did nothing.
 */
test.describe('Idle now from the dock\'s More, by touch, at the wall\'s size', () => {
  test.skip(process.env.E2E_HAS_TEST_DB !== '1', 'needs the seeded test database');
  test.setTimeout(90_000);
  test.use({ viewport: { width: 1920, height: 1080 }, hasTouch: true });

  test('the idle scene shows, More and the dock are gone, and it stays idle', async ({ page }) => {
    await page.addInitScript(() => {
      // This screen's Auto-hide navigation is on: the dock tucks behind Menu.
      window.localStorage.setItem('prism:auto-hide-ui', 'true');
      // The screen rests as its dashboard: the unticked widgets fade out.
      window.localStorage.setItem('prism-screen-day', JSON.stringify({
        day: 'dashboard', night: 'dashboard', switch: { by: 'sun', duskOffset: 30, dawnOffset: -30 }, nightLevel: 0,
      }));
    });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: process.env.E2E_PIN || '1234' } })).ok(), 'precondition: login must succeed').toBe(true);
    const layout = await (await page.request.post('/api/layouts', { data: { name: `Idle now ${Date.now()}`, widgets: DEFAULT_TEMPLATE.widgets } })).json() as { id: string; slug: string };
    const shopping = page.locator('.widget-cell[data-widget="shopping"]');
    const opacity = () => shopping.evaluate((el) => Number(getComputedStyle(el).opacity));
    try {
      await page.goto(`/d/${layout.slug}`);
      await shopping.waitFor({ timeout: 60_000 });
      expect(await opacity(), 'premise: awake, Shopping shows').toBe(1);
      await openDock(page, { touch: true });
      await page.locator('[data-dock-more]').tap();
      const panel = page.locator('[data-dock-more-panel]');
      await expect(panel).toBeVisible();
      await panel.locator('[data-dock-screen-jobs] [data-screen-job="screensaver"]').tap();
      await expect(panel, 'More closes').toHaveCount(0);
      await expect.poll(opacity, { message: 'the idle scene shows: Shopping fades out' }).toBe(0);
      await expect(page.locator('[data-dock]'), 'the dock goes with it').toHaveAttribute('aria-hidden', 'true');
      await page.waitForTimeout(3000);
      expect(await opacity(), 'still idle three seconds on').toBe(0);
      await expect(page.locator('[data-dock-more-panel]')).toHaveCount(0);
    } finally {
      await page.request.delete(`/api/layouts/${layout.id}`);
    }
  });
});

/**
 * #1442: on a Glass or Frosted card the Calendar widget's events are only a
 * tint of the person's colour and fade with the card, not blocks of the card
 * colour or of a second layer of glass. Measured with no photo behind the card.
 */
test.describe('Calendar widget events on a see-through card', () => {
  test.skip(process.env.E2E_HAS_TEST_DB !== '1', 'needs the seeded test database');
  test.setTimeout(90_000);

  for (const fill of ['glass', 'frosted'] as const) test(`on ${fill}, an event is a tint that fades with the card, not a block`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.addInitScript(() => {
      localStorage.setItem('prism-wallpaper-enabled', 'false');
      localStorage.setItem('prism-calendar-view', 'agenda');
      localStorage.setItem('prism-calendar-display-mode', 'inline');
    });
    const parentId = getSeededParentId();
    expect((await page.request.post('/api/auth/login', { data: { userId: parentId, pin: process.env.E2E_PIN || '1234' } })).ok()).toBe(true);
    const start = new Date(); start.setDate(start.getDate() + 1); start.setHours(15, 0, 0, 0);
    const title = `${fill} event ${Date.now()}`;
    const created = await page.request.post('/api/events', { data: { createdBy: parentId, title, startTime: start.toISOString(), endTime: new Date(start.getTime() + 3_600_000).toISOString(), allDay: false } });
    expect(created.status(), 'precondition: the event is created').toBe(201);
    const eventId = (await created.json()).id as string;
    const layout = await (await page.request.post('/api/layouts', { data: { name: `${fill} events ${Date.now()}`, widgets: [{ i: 'calendar', x: 0, y: 0, w: 30, h: 20, backgroundColor: fill }] } })).json();
    const alpha = (c: string) => {
      const slash = /\/\s*([\d.]+)\s*\)$/.exec(c);
      if (slash) return Number(slash[1]);
      const rgba = /^rgba\([^,]+,[^,]+,[^,]+,\s*([\d.]+)\)$/.exec(c);
      return rgba ? Number(rgba[1]) : 1;
    };
    try {
      await page.goto(`/d/${layout.slug}`);
      const cell = page.locator(`.widget-cell[data-widget="calendar"][data-fill="${fill}"]`);
      const chip = cell.locator('[data-scroll-anchor*=":"]').filter({ hasText: title }).first();
      await chip.waitFor({ timeout: 60_000 });
      await expect(page.locator('html'), 'premise: no photo behind the card').not.toHaveAttribute('data-wallpaper', /.*/);
      const card = alpha(await cell.evaluate((el) => getComputedStyle(el).backgroundColor));
      expect(card, 'premise: the card is see-through').toBeLessThan(1);
      // Only the tint of the person's colour (16% light, 26% dark), with no
      // ground of its own. A second layer of glass under it read as white.
      const event = alpha(await chip.evaluate((el) => getComputedStyle(el).backgroundColor));
      expect(event, 'the event is only a tint, not a block').toBeLessThan(0.3);
    } finally {
      await page.request.delete(`/api/layouts/${layout.id}`);
      await page.request.delete(`/api/events/${eventId}`);
    }
  });
});
