import { test, expect } from '@playwright/test';
import { getSeededParentId } from './helpers/auth';

/**
 * Meals and Messages in the new look (#882): Meals says what is for dinner
 * tonight first and shows a linked recipe's photo; both pages use quiet rows
 * at least 56px tall, with the message at prose size.
 */
const HAS_TEST_DB = process.env.E2E_HAS_TEST_DB === '1';
const PIN = process.env.E2E_PIN || '1234';
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const;

function ymd(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

test.describe('Meals and Messages pages', () => {
  test.skip(!HAS_TEST_DB, 'needs the seeded test database');
  test.setTimeout(90_000);

  test.beforeEach(async ({ page }) => {
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
  });

  test('Meals: Tonight first, the recipe photo on its row, rows at least 56px', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const tag = Date.now();
    const recipe = await (await page.request.post('/api/recipes', {
      data: { name: `Photo recipe ${tag}`, imageUrl: '/logo-prism.png' },
    })).json();
    // The week can start on Sunday or Monday; plan tonight in both so the
    // page finds it whichever the instance uses.
    const now = new Date();
    const sun = new Date(now); sun.setDate(now.getDate() - now.getDay());
    const mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const name = `Tonight dinner ${tag}`;
    const meals: string[] = [];
    for (const weekOf of new Set([ymd(sun), ymd(mon)])) {
      const res = await page.request.post('/api/meals', {
        data: { name, weekOf, dayOfWeek: DAYS[now.getDay()], mealType: 'dinner', recipeId: recipe.id },
      });
      expect(res.ok()).toBe(true);
      meals.push((await res.json()).id);
    }
    try {
      await page.goto('/meals');
      // The seed may already plan a dinner tonight, and Tonight names the
      // first, so it names a dinner, not necessarily this one.
      const tonight = page.locator('[data-meals-tonight]');
      await expect(tonight).toHaveText(/^Tonight: \S/, { timeout: 60_000 });
      const first = (await tonight.textContent())!.replace(/^Tonight: /, '');
      await expect(page.locator('[data-meal-row]').filter({ hasText: first }).first(), 'Tonight names a planned dinner').toBeVisible();
      const row = page.locator('[data-meal-row]').filter({ hasText: name }).first();
      await expect(row.locator('[data-meal-photo]')).toBeVisible();
      const heights = await page.locator('[data-meal-row]').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      expect(heights.length).toBeGreaterThan(0);
      for (const h of heights) expect(h).toBeGreaterThanOrEqual(56);
      await expect(page.locator('[data-meals-day-heading]').filter({ hasText: 'Today' })).toHaveCount(1);
    } finally {
      for (const id of meals) await page.request.delete(`/api/meals/${id}`);
      await page.request.delete(`/api/recipes/${recipe.id}`);
    }
  });

  // #1496: one entry puts a meal on several days, such as leftovers.
  test('Meals: one entry puts a meal on each day picked', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const name = `Lasagna ${Date.now()}`;
    type Row = { id: string; name: string; dayOfWeek: string };
    const mine = async (): Promise<Row[]> => {
      // The weeks around today, as the page asks; the form plans this week.
      const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
      const data = await (await page.request.get(`/api/meals?from=${day(-8)}&to=${day(8)}`)).json();
      return ((data.meals ?? data) as Row[]).filter((m) => m.name === name);
    };
    try {
      await page.goto('/meals');
      await page.getByRole('button', { name: 'Add', exact: true }).first().click({ timeout: 30_000 });
      await page.getByRole('menuitem', { name: 'Add meal' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add Meal' });
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await dialog.getByPlaceholder('Meal name...').fill(name);
      const want = ['tuesday', 'wednesday', 'thursday'];
      for (const day of want) {
        const button = dialog.locator(`[data-meal-day="${day}"]`);
        if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
      }
      // The day the form opened on, when it is not one of the three.
      for (const day of DAYS.filter((d) => !want.includes(d))) {
        const button = dialog.locator(`[data-meal-day="${day}"][aria-pressed="true"]`);
        if (await button.count()) await button.click();
      }
      await expect(dialog.locator('[data-meal-day][aria-pressed="true"]')).toHaveCount(3);
      const posted: number[] = [];
      page.on('response', (r) => { if (new URL(r.url()).pathname === '/api/meals' && r.request().method() === 'POST') posted.push(r.status()); });
      await dialog.getByRole('button', { name: 'Add Meal' }).click({ timeout: 10_000 });
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => posted, { timeout: 15_000 }).toEqual([201, 201, 201]);

      await expect.poll(async () => (await mine()).map((m) => m.dayOfWeek).sort()).toEqual(['thursday', 'tuesday', 'wednesday']);
      await expect(page.locator('[data-meal-row]').filter({ hasText: name })).toHaveCount(3);
    } finally {
      for (const m of await mine()) await page.request.delete(`/api/meals/${m.id}`);
    }
  });

  // #1572: a meal repeats with the event form's Repeat choices. Its meals are
  // made ahead as dates are read, a meal deleted alone stays deleted, and
  // "This and later ones" ends the repeat.
  test('Meals: a weekly meal shows on later weeks, and deleting can end the repeat', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const name = `Pizza night ${Date.now()}`;
    type Row = { id: string; name: string; date: string; seriesId: string | null };
    const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
    const mine = async (to: number): Promise<Row[]> => {
      const data = await (await page.request.get(`/api/meals?from=${day(-8)}&to=${day(to)}`)).json();
      return ((data.meals ?? data) as Row[]).filter((m) => m.name === name).sort((a, b) => a.date.localeCompare(b.date));
    };
    try {
      await page.goto('/meals');
      await page.getByRole('button', { name: 'Add', exact: true }).first().click({ timeout: 30_000 });
      await page.getByRole('menuitem', { name: 'Add meal' }).click();
      const dialog = page.getByRole('dialog', { name: 'Add Meal' });
      await expect(dialog).toBeVisible({ timeout: 10_000 });
      await dialog.getByPlaceholder('Meal name...').fill(name);
      await expect(dialog.locator('[data-meal-day][aria-pressed="true"]')).toHaveCount(1);
      await dialog.getByRole('combobox', { name: 'Repeat' }).click();
      await page.getByRole('option', { name: 'Weekly' }).click();
      const saved = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/meals' && r.request().method() === 'POST');
      await dialog.getByRole('button', { name: 'Add Meal' }).click({ timeout: 10_000 });
      expect((await saved).status()).toBe(201);
      await expect(dialog).toHaveCount(0);

      // Read 20 weeks ahead, past the 8 weeks a new series makes at once:
      // one meal a week, 7 days apart, all of one series.
      const first = await mine(140);
      expect(first.length).toBeGreaterThanOrEqual(20);
      expect(new Set(first.map((m) => m.seriesId)).size).toBe(1);
      expect(first[0]!.seriesId).toBeTruthy();
      for (let i = 1; i < first.length; i++) {
        expect((Date.parse(first[i]!.date) - Date.parse(first[i - 1]!.date)) / 86_400_000).toBe(7);
      }

      // Next week's planner shows it.
      await page.getByRole('button', { name: 'Next week' }).click();
      await expect(page.locator('[data-meal-row]').filter({ hasText: name })).toHaveCount(1, { timeout: 15_000 });

      // A meal deleted alone does not come back when later dates are read.
      const third = first[2]!;
      expect((await page.request.delete(`/api/meals/${third.id}`)).ok()).toBe(true);
      const afterOne = await mine(180);
      expect(afterOne.map((m) => m.date)).not.toContain(third.date);
      expect(afterOne.length).toBeGreaterThan(first.length - 1);

      // "This and later ones" on next week's meal ends the repeat: only the
      // first meal is left, and reading further makes no more.
      await page.locator('[data-meal-row]').filter({ hasText: name }).getByRole('button', { name: 'Delete meal' }).click({ force: true });
      const confirm = page.getByRole('alertdialog');
      await expect(confirm).toContainText('Delete this repeating meal?');
      await confirm.getByRole('button', { name: 'This and later ones' }).click();
      await expect.poll(async () => (await mine(200)).map((m) => m.date)).toEqual([first[0]!.date]);
    } finally {
      for (const m of await mine(400)) await page.request.delete(`/api/meals/${m.id}?scope=later`);
    }
  });

  test('Meals on a phone: a long description is one line, not the whole recipe (#1020)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const tag = Date.now();
    const long = Array.from({ length: 30 }, (_, i) => `Step ${i + 1}: stir the pot and season to taste.`).join(' ');
    const now = new Date();
    const sun = new Date(now); sun.setDate(now.getDate() - now.getDay());
    const mon = new Date(now); mon.setDate(now.getDate() - ((now.getDay() + 6) % 7));
    const name = `Long recipe dinner ${tag}`;
    const meals: string[] = [];
    for (const weekOf of new Set([ymd(sun), ymd(mon)])) {
      const res = await page.request.post('/api/meals', { data: { name, weekOf, dayOfWeek: DAYS[now.getDay()], mealType: 'dinner', description: long } });
      expect(res.ok()).toBe(true);
      meals.push((await res.json()).id);
    }
    try {
      await page.goto('/meals');
      const desc = page.locator('[data-meal-row]').filter({ hasText: name }).first().locator('[data-meal-description]');
      await expect(desc).toBeVisible({ timeout: 60_000 });
      const m = await desc.evaluate((e) => ({ h: e.getBoundingClientRect().height, line: parseFloat(getComputedStyle(e).lineHeight) }));
      expect(m.h, 'one line').toBeLessThanOrEqual(m.line + 1);
    } finally {
      for (const id of meals) await page.request.delete(`/api/meals/${id}`);
    }
  });

  test('Meals widget opens at the next meal, past meals greyed above, and follows the clock (#1370)', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const tag = Date.now();
    // A far week the seed never touches: Monday 2027-03-08 to Saturday 03-13,
    // inside the visible week whether it starts on Sunday or Monday.
    const plan: Array<[string, 'breakfast' | 'lunch' | 'dinner']> = [
      ['monday', 'dinner'], ['tuesday', 'dinner'], ['wednesday', 'dinner'],
      ['thursday', 'breakfast'], ['thursday', 'lunch'], ['thursday', 'dinner'],
      ['friday', 'breakfast'], ['friday', 'dinner'], ['saturday', 'lunch'], ['saturday', 'dinner'],
    ];
    const name = (day: string, type: string) => `${day} ${type} ${tag}`;
    const ids: string[] = [];
    const layout = await (await page.request.post('/api/layouts', {
      // A small Meals tile beside two others, so it keeps its size.
      data: { name: `Meals next ${tag}`, widgets: [
        { i: 'meals', x: 0, y: 0, w: 12, h: 8, visible: true },
        { i: 'clock', x: 12, y: 0, w: 36, h: 32, visible: true },
        { i: 'messages', x: 0, y: 8, w: 12, h: 24, visible: true },
      ] },
    })).json();
    try {
      for (const [day, type] of plan) {
        const res = await page.request.post('/api/meals', { data: { name: name(day, type), weekOf: '2027-03-08', dayOfWeek: day, mealType: type } });
        expect(res.ok()).toBe(true);
        ids.push((await res.json()).id);
      }
      // Thursday 13:30: breakfast (over 8:00) and lunch (over 13:00) are done,
      // dinner (18:00) is next.
      await page.clock.install({ time: new Date(2027, 2, 11, 13, 30) });
      await page.goto(`/d/${layout.slug}`);
      const list = page.locator('.widget-cell[data-widget="meals"] [data-meals-list]');
      const row = (day: string, type: string) => list.locator('[data-scroll-anchor^="meal-"]').filter({ hasText: name(day, type) });
      await expect(row('thursday', 'dinner')).toBeAttached({ timeout: 60_000 });
      await page.clock.runFor(2_000);

      const offset = (target: ReturnType<typeof row>) => target.evaluate((el) => {
        const box = el.closest('[data-meals-list]')!;
        return Math.round(el.getBoundingClientRect().top - box.getBoundingClientRect().top);
      });
      const size = await list.evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight, top: el.scrollTop }));
      expect(size.scroll, 'premise: the list is longer than the widget').toBeGreaterThan(size.client);
      await expect.poll(async () => Math.abs(await offset(row('thursday', 'dinner'))), 'the next meal is the top row').toBeLessThanOrEqual(1);

      // Lunch is over: greyed, above the top, reached by scrolling up.
      const lunch = row('thursday', 'lunch');
      await expect(lunch).toHaveAttribute('data-meal-over', 'true');
      expect(Number(await lunch.evaluate((el) => getComputedStyle(el).opacity))).toBeLessThan(1);
      await expect(row('thursday', 'dinner')).not.toHaveAttribute('data-meal-over');
      expect(await offset(lunch), 'lunch sits above the top').toBeLessThan(0);
      await list.hover();
      await page.mouse.wheel(0, -2000);
      await expect.poll(() => list.evaluate((el) => el.scrollTop), 'scrolled to the top').toBe(0);
      expect(await offset(lunch)).toBeGreaterThanOrEqual(0);

      // Left alone for the quiet spell, it goes back to the next meal.
      await page.clock.runFor(15_000);
      expect(await list.evaluate((el) => el.scrollTop), 'not moved while recently touched').toBe(0);
      await page.clock.runFor(20_000);
      await expect.poll(async () => Math.abs(await offset(row('thursday', 'dinner'))), 'back at the next meal').toBeLessThanOrEqual(1);

      // 19:05: dinner is over, Friday is next, and its day heading is the top.
      await page.clock.fastForward('05:35:00');
      await page.clock.runFor(31_000);
      await expect(row('thursday', 'dinner')).toHaveAttribute('data-meal-over', 'true');
      await expect.poll(() => list.evaluate((el) => {
        const day = el.querySelector('[data-scroll-anchor="day-2027-03-12"]')!;
        return Math.abs(day.getBoundingClientRect().top - el.getBoundingClientRect().top);
      }), 'Friday is the top row').toBeLessThanOrEqual(1);
    } finally {
      for (const id of ids) await page.request.delete(`/api/meals/${id}`);
      await page.request.delete(`/api/layouts/${layout.id}`);
    }
  });

  test('Messages: quiet rows with the sender as meta and the message at prose size', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const text = `A quiet note ${Date.now()}`;
    const msg = await (await page.request.post('/api/messages', { data: { message: text, authorId: getSeededParentId() } })).json();
    try {
      await page.goto('/messages');
      const row = page.locator('[data-message-row]').filter({ hasText: text });
      await expect(row).toBeVisible({ timeout: 60_000 });
      const box = await row.evaluate((e) => {
        const cs = getComputedStyle(e);
        return { h: e.getBoundingClientRect().height, border: cs.borderTopWidth };
      });
      expect(box.h).toBeGreaterThanOrEqual(56);
      expect(box.border, 'a row, not a bordered card').toBe('0px');
      await expect(row.locator('[data-person-mark]')).toHaveCount(1);
      const sizes = await row.evaluate((e) => {
        const px = (sel: string) => parseFloat(getComputedStyle(e.querySelector(sel)!).fontSize);
        return { text: px('[data-message-text]'), sender: px('[data-message-sender]') };
      });
      expect(sizes.text, 'the message reads larger than its meta').toBeGreaterThan(sizes.sender);
      expect(sizes.text).toBeGreaterThanOrEqual(16);
    } finally {
      await page.request.delete(`/api/messages/${msg.id}`);
    }
  });
});
