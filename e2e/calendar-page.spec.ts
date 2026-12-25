import { test, expect, type Page } from './helpers/test';
import { getSeededParentId } from './helpers/auth';

/**
 * The Calendar page in the new look (#879): one Add pill, the calendar
 * filters as a quiet row of person dots, day numbers in the display face with
 * today on a disc, and agenda days headed by a word.
 */
const HAS_TEST_DB = process.env.E2E_HAS_TEST_DB === '1';
const PIN = process.env.E2E_PIN || '1234';

async function login(page: Page) {
  expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
}

/** Every visible text node's computed size, against the page's own floor. */
async function smallestText(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.fontSize = 'var(--text-floor)';
    document.body.appendChild(probe);
    const floor = parseFloat(getComputedStyle(probe).fontSize);
    probe.remove();
    let min = Infinity; let where = '';
    const walker = document.createTreeWalker(document.querySelector('main') ?? document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      if (!el || !n.textContent?.trim()) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < min) { min = size; where = n.textContent.trim().slice(0, 40); }
    }
    return { floor, min, where };
  });
}

test.describe('the Calendar page', () => {
  test.skip(!HAS_TEST_DB, 'needs the seeded test database');
  test.setTimeout(90_000);

  // The date was cut to one letter on a tablet, and short on an iPad held sideways.
  test('the date is never cut on a tablet, in any view', async ({ page }) => {
    await login(page);
    await page.goto('/calendar');
    const title = page.locator('[data-subpage-header] h1');
    for (const view of ['day', 'week', 'multiWeek', 'month', 'agenda']) {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.evaluate((v) => localStorage.setItem('prism-calendar-view-type', v), view);
      await page.reload();
      await expect(title).toBeVisible({ timeout: 60_000 });
      for (const width of [768, 820, 1024, 1180, 1279]) {
        await page.setViewportSize({ width, height: 800 });
        await expect(page.locator('[data-calendar-add-pill]')).toBeVisible();
        const m = await title.evaluate((el) => {
          const header = el.closest('[data-subpage-header]')!;
          const [t, row] = [el.getBoundingClientRect(), header.firstElementChild!.getBoundingClientRect()];
          return { across: el.scrollWidth - el.clientWidth, down: el.scrollHeight - el.clientHeight, over: header.scrollWidth - header.clientWidth, inside: t.top >= row.top && t.bottom <= row.bottom };
        });
        expect(m, `${view} at ${width}`).toEqual({ across: 0, down: 0, over: 0, inside: true });
      }
    }
  });

  test('month: one Add pill, dot filters, the day numbers in the display face and today on a disc', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await login(page);
    await page.addInitScript(() => localStorage.setItem('prism-calendar-view-type', 'month'));
    await page.goto('/calendar');
    const add = page.locator('[data-calendar-add-pill]');
    await expect(add).toBeVisible({ timeout: 60_000 });
    // The Add pill is the height of Today beside it, not a size above the
    // rest of the header.
    const box = (await add.boundingBox())!;
    const today = (await page.getByRole('button', { name: /^Today$/ }).boundingBox())!;
    expect(Math.abs(box.height - today.height)).toBeLessThanOrEqual(1);
    await expect(page.locator('[data-calendar-add-pill]'), 'one Add').toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Manage$/ }), 'Manage is in the menu').toHaveCount(0);

    // Filters: no filled chip, each at least 44px.
    const filters = page.locator('[data-calendar-filter]');
    // The calendars load after the page; wait for more than "All".
    await expect(filters.nth(1)).toBeVisible();
    const looks = await filters.evaluateAll((els) => els.map((e) => ({
      bg: getComputedStyle(e).backgroundColor,
      h: e.getBoundingClientRect().height,
    })));
    for (const l of looks) {
      expect(l.bg, 'a filter is a dot and a name, not a filled chip').toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
      expect(l.h).toBeGreaterThanOrEqual(44);
    }

    const todayNum = page.locator('[data-month-daynum][data-today]');
    await expect(todayNum).toHaveCount(1);
    const style = await todayNum.evaluate((e) => {
      const cs = getComputedStyle(e);
      const probe = document.createElement('span');
      probe.style.fontFamily = 'var(--font-display)';
      document.body.appendChild(probe);
      const face = getComputedStyle(probe).fontFamily;
      probe.remove();
      return { font: cs.fontFamily, face, body: getComputedStyle(document.body).fontFamily, bg: cs.backgroundColor, ink: cs.color };
    });
    expect(style.font, 'the day number is in the display face').toBe(style.face);
    expect(style.face).not.toBe(style.body);
    expect(style.bg, 'today is on a disc').not.toMatch(/rgba\(0, 0, 0, 0\)/);
    expect(style.bg, 'the disc is not a second accent colour').not.toBe(style.ink);

    const text = await smallestText(page);
    expect(text.min, `smallest text "${text.where}"`).toBeGreaterThanOrEqual(text.floor);
  });

  // #1082 (part of #1043): the page asks for the months around the date it
  // shows, not four years, and paging into a later quarter still finds a
  // later event.
  test('fetches the months around the shown date, and paging finds later events', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await login(page);
    const title = `Five months on ${Date.now()}`;
    const start = new Date(); start.setDate(15); start.setMonth(start.getMonth() + 5); start.setHours(10, 0, 0, 0);
    const res = await page.request.post('/api/events', {
      data: { title, startTime: start.toISOString(), endTime: new Date(start.getTime() + 3_600_000).toISOString(), allDay: false, createdBy: getSeededParentId() },
    });
    expect(res.status()).toBe(201);
    const id = (await res.json()).id;
    const spans: number[] = [];
    page.on('request', (r) => {
      const u = new URL(r.url());
      if (u.pathname !== '/api/events') return;
      const from = Date.parse(u.searchParams.get('startDate') ?? '');
      const to = Date.parse(u.searchParams.get('endDate') ?? '');
      if (from && to) spans.push((to - from) / 86_400_000);
    });
    try {
      await page.addInitScript(() => localStorage.setItem('prism-calendar-view-type', 'month'));
      await page.goto('/calendar');
      await expect(page.locator('[data-calendar-add-pill]')).toBeVisible({ timeout: 60_000 });
      // The grid, not just the page around it: the month view's code loads
      // after the page, behind its own spinner, and an observer started
      // before then saw that spinner and failed the test.
      await expect(page.locator('[data-month-day]').first()).toBeVisible({ timeout: 60_000 });
      await expect.poll(() => spans.length, { timeout: 15_000 }).toBeGreaterThan(0);
      expect(Math.max(...spans), 'days asked for at once').toBeLessThan(300);
      // Paging into the next quarter loads its window behind the events on
      // screen: no spinner replaces the calendar.
      await page.evaluate(() => {
        const w = window as unknown as { __spun: boolean };
        w.__spun = false;
        new MutationObserver(() => { if (document.querySelector('main .animate-spin')) w.__spun = true; })
          .observe(document.body, { childList: true, subtree: true });
      });
      const next = page.getByRole('button', { name: 'Next', exact: true });
      for (let i = 0; i < 5; i++) await next.click();
      await expect(page.getByText(title).first(), 'the later event, from the next window').toBeVisible({ timeout: 15_000 });
      expect(await page.evaluate(() => (window as unknown as { __spun: boolean }).__spun), 'no spinner while paging').toBe(false);
    } finally {
      await page.request.delete(`/api/events/${id}`);
    }
  });

  test('agenda: days are headed by a word, the date beside it as meta', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await login(page);
    const start = new Date(); start.setDate(start.getDate() + 1); start.setHours(15, 0, 0, 0);
    const ev = await page.request.post('/api/events', {
      data: { title: `Agenda word ${Date.now()}`, startTime: start.toISOString(), endTime: new Date(start.getTime() + 3600_000).toISOString(), allDay: false, createdBy: getSeededParentId() },
    });
    expect(ev.status()).toBe(201);
    const id = (await ev.json()).id;
    try {
      await page.addInitScript(() => localStorage.setItem('prism-calendar-view-type', 'agenda'));
      await page.goto('/calendar');
      const words = page.locator('[data-agenda-day-word]');
      await expect(words.filter({ hasText: /^Tomorrow$/ })).toHaveCount(1, { timeout: 60_000 });
      for (const w of await words.allTextContents()) {
        expect(w, 'a word, not a full date').toMatch(/^[A-Za-z]+$/);
      }
      const sizes = await words.first().evaluate((e) => ({
        word: parseFloat(getComputedStyle(e).fontSize),
        date: parseFloat(getComputedStyle(e.nextElementSibling!).fontSize),
      }));
      expect(sizes.word).toBeGreaterThan(sizes.date);
      const text = await smallestText(page);
      expect(text.min, `smallest text "${text.where}"`).toBeGreaterThanOrEqual(text.floor);
    } finally {
      await page.request.delete(`/api/events/${id}`);
    }
  });

  // #1493 changed the calendar's drag sensors; a mouse still drags a task to
  // another day.
  test('agenda with a mouse: a task dragged to tomorrow moves to tomorrow', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await login(page);
    const d = new Date();
    const key = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const tomorrow = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const res = await page.request.post('/api/tasks', { data: { title: `Mouse drag ${Date.now()}`, dueDate: key(d) } });
    expect(res.ok()).toBe(true);
    const task = await res.json();
    try {
      await page.addInitScript(() => {
        localStorage.setItem('prism-calendar-view-type', 'agenda');
        localStorage.setItem('prism-calendar-display-mode', 'cards');
      });
      await page.goto('/calendar');
      const row = page.locator('[data-scroll-anchor]:not(:has([data-scroll-anchor]))').filter({ hasText: task.title });
      await expect(row).toBeVisible({ timeout: 60_000 });
      const target = page.locator('[data-agenda-day]').filter({ has: page.locator('[data-agenda-day-word]', { hasText: /^Tomorrow$/ }) });
      const from = (await row.boundingBox())!;
      const to = (await target.boundingBox())!;
      await page.mouse.move(from.x + 20, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(from.x + 20, from.y + from.height / 2 + 10, { steps: 3 });
      await page.mouse.move(to.x + 40, to.y + Math.min(to.height / 2, 30), { steps: 12 });
      await page.mouse.up();
      await expect.poll(async () => {
        const t = await (await page.request.get(`/api/tasks/${task.id}`)).json();
        return String(t.dueDate ?? '').slice(0, 10);
      }, { message: 'the task is due tomorrow' }).toBe(key(tomorrow));
    } finally {
      await page.request.delete(`/api/tasks/${task.id}`);
    }
  });

  // #1493: a swipe that starts on a task, chore or meal in the agenda scrolls
  // it. Their rows can be dragged, and used to turn the browser's panning off.
  test('agenda on a touch screen: a swipe that starts on a task scrolls the list, a long press drags it', async ({ browser }, info) => {
    // A tablet: a phone shows its own Upcoming list, without tasks to drag.
    // Upright, so Tomorrow sits clear of the bottom fifth, where a drag
    // scrolls the list on by itself (#1516).
    const context = await browser.newContext({
      viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true,
      baseURL: info.project.use.baseURL, timezoneId: info.project.use.timezoneId,
    });
    const page = await context.newPage();
    await login(page);
    const tag = Date.now();
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const t1 = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
    const tomorrowKey = `${t1.getFullYear()}-${String(t1.getMonth() + 1).padStart(2, '0')}-${String(t1.getDate()).padStart(2, '0')}`;
    const made: string[] = [];
    try {
      // Enough tasks today that the agenda has to scroll.
      for (let i = 0; i < 18; i++) {
        const res = await page.request.post('/api/tasks', { data: { title: `Swipe task ${String(i).padStart(2, '0')} ${tag}`, dueDate: today } });
        expect(res.ok()).toBe(true);
        made.push((await res.json()).id);
      }
      // Tasks, chores and meals join the calendar in the cards display.
      await page.addInitScript(() => {
        localStorage.setItem('prism-calendar-view-type', 'agenda');
        localStorage.setItem('prism-calendar-display-mode', 'cards');
      });
      await page.goto('/calendar');
      const row = page.locator('[data-scroll-anchor]:not(:has([data-scroll-anchor]))').filter({ hasText: `Swipe task 03 ${tag}` });
      await expect(row).toBeVisible({ timeout: 60_000 });

      // Everything that can scroll, added up: the list, or the page around it.
      const scrolled = () => page.evaluate(() => [document.scrollingElement, ...document.querySelectorAll('*')]
        .reduce((sum, el) => sum + (el ? el.scrollTop : 0), 0));
      await row.scrollIntoViewIfNeeded();
      const before = await scrolled();
      const box = (await row.boundingBox())!;
      const x = Math.round(box.x + box.width / 2);
      const y = Math.round(box.y + box.height / 2);
      const dy = Math.min(300, y - 10);
      // A finger lands on the task and moves straight up, as a real swipe
      // does: touch events through the browser's own input path, which
      // honours touch-action.
      const cdp = await context.newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 1; i <= 12; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - (dy * i) / 12 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await expect.poll(scrolled, { message: 'the agenda scrolled' }).toBeGreaterThan(before + 100);

      // A press held for half a second still picks the task up and drags it.
      // Today's last task, scrolled to the top so Tomorrow is on screen too.
      const held = page.locator('[data-scroll-anchor]:not(:has([data-scroll-anchor]))').filter({ hasText: `Swipe task 00 ${tag}` });
      const target = page.locator('[data-agenda-day]').filter({ has: page.locator('[data-agenda-day-word]', { hasText: /^Tomorrow$/ }) });
      // Let the swipe's fling stop, so the positions measured below hold.
      const settle = async () => {
        let last = -1;
        await expect.poll(async () => { const now = await scrolled(); const same = now === last; last = now; return same; }, { intervals: [250] }).toBe(true);
      };
      await settle();
      // To the top, but below the day's pinned heading: a press on the
      // heading picks nothing up (#1516).
      await held.evaluate((el) => {
        const pin = el.closest('[data-agenda-day]')?.querySelector<HTMLElement>('[data-agenda-day-pin]');
        (el as HTMLElement).style.scrollMarginTop = `${(pin?.offsetHeight ?? 0) + 8}px`;
        el.scrollIntoView({ block: 'start' });
      });
      await settle();
      const from = (await held.boundingBox())!;
      const to = (await target.boundingBox())!;
      const fx = Math.round(from.x + 20);
      const fy = Math.round(from.y + from.height / 2);
      expect(await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[aria-roledescription="draggable"]'), { x: fx, y: fy }),
        'precondition: the press lands on the task').toBe(true);
      const tx = Math.round(to.x + 40);
      // Inside Tomorrow: the days below shift a little as the drag lifts the row.
      const ty = Math.round(to.y + 60);
      expect(ty, 'precondition: Tomorrow is on screen, above the strip where a drag scrolls').toBeLessThan(1180 * 0.8);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: fx, y: fy }] });
      await page.waitForTimeout(700);
      for (let i = 1; i <= 20; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: fx + ((tx - fx) * i) / 20, y: fy + ((ty - fy) * i) / 20 }] });
        await page.waitForTimeout(30);
      }
      // The finger rests on the day before it lifts, as a hand does.
      await page.waitForTimeout(300);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      const heldId = made[0];
      await expect.poll(async () => {
        const t = await (await page.request.get(`/api/tasks/${heldId}`)).json();
        return String(t.dueDate ?? '').slice(0, 10);
      }, { message: 'the held task is due tomorrow' }).toBe(tomorrowKey);
    } finally {
      for (const id of made) await page.request.delete(`/api/tasks/${id}`);
      await context.close();
    }
  });
});
