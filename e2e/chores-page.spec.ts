import { test, expect, type Page } from './helpers/test';
import { getSeededParentId, getFirstParent, verifySettingsPinViaAPI } from './helpers/auth';

/**
 * The Chores page (#880) opens on what to do: list rows (#932) at least 56px
 * tall, no on or off switch outside Manage, and a tick with Undo. A chore
 * done today leaves the list and cannot be ticked again (#984, #1051); a row
 * shows the person's dot, not a ring to aim for, and its title strikes
 * through on the tap.
 */
const HAS_TEST_DB = process.env.E2E_HAS_TEST_DB === '1';
const PIN = process.env.E2E_PIN || '1234';

/**
 * Today where the household is: the server's "today" for a due date. The
 * stored zone when there is one, else the server's own zone, which is this
 * machine's (the test server runs here, as in CI).
 */
async function householdToday(page: Page): Promise<string> {
  const stored = (await (await page.request.get('/api/settings')).json())?.settings?.timezone;
  const zone = typeof stored === 'string' && stored ? stored : Intl.DateTimeFormat().resolvedOptions().timeZone;
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date());
}

test.describe('the Chores page', () => {
  test.skip(!HAS_TEST_DB, 'needs the seeded test database');
  test.setTimeout(90_000);

  test('a do list first, switches behind Manage, and a tick that can be undone', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    // The security setting needs the Settings PIN (#1529).
    expect((await page.request.post('/api/auth/verify-pin', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    const settings = (await (await page.request.get('/api/settings')).json()).settings ?? {};
    const original = settings.security ?? {};
    const completions = async (choreId: string) => {
      const res = await (await page.request.get('/api/chores/completions?days=2&limit=100')).json();
      return ((res.completions ?? res) as Array<{ choreId: string }>).filter((c) => c.choreId === choreId).length;
    };
    // Its own chore, due today, so the test never depends on what earlier runs left ticked.
    const today = await householdToday(page);
    const title = `Water the ferns ${Date.now()}`;
    const created = await page.request.post('/api/chores', {
      data: { title, category: 'cleaning', frequency: 'daily', pointValue: 3, requiresApproval: false, nextDue: today },
    });
    expect(created.status()).toBe(201);
    const chore = await created.json();
    try {
      await page.request.patch('/api/settings', { data: { key: 'security', value: { ...original, requirePinForEveryChange: false } } });
      await page.goto('/chores');
      const rows = page.locator('[data-chores-do] [data-list-row]');
      await expect(rows.first()).toBeVisible({ timeout: 60_000 });
      const heights = await rows.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
      for (const h of heights) expect(h, 'row height').toBeGreaterThanOrEqual(56);
      await expect(page.getByRole('switch'), 'no on or off switch outside Manage').toHaveCount(0);
      const mine = page.locator('[data-chores-section="today"] [data-list-row]').filter({ hasText: title });
      await expect(mine.locator('[data-person-mark="dot"]'), 'the person as a dot').toHaveCount(1);
      await expect(mine.locator('[data-person-mark="ring"]'), 'no ring that reads as a checkbox').toHaveCount(0);

      // Tick it; Undo takes it back.
      const before = await completions(chore.id);
      await page.locator('[data-chores-section="today"] [data-list-row]').filter({ hasText: title }).locator('button').first().click();
      // The who-did-it picker may open first; wait for it or the Undo, whichever comes.
      const who = page.getByRole('dialog', { name: 'Who did it?' });
      const undo = page.getByRole('button', { name: 'Undo' });
      await expect(who.or(undo).first()).toBeVisible({ timeout: 15_000 });
      if (await who.isVisible()) await who.getByRole('button').first().click();
      await expect(undo).toBeVisible();
      await expect.poll(() => completions(chore.id)).toBe(before + 1);

      // Done for today (#984, #1051): it leaves the list, not even waiting
      // under Tomorrow or Later, and a second tick is still refused.
      await expect(page.locator('[data-chores-do]').getByText(title, { exact: true }), 'gone once done').toHaveCount(0, { timeout: 15_000 });
      const again = await page.request.post(`/api/chores/${chore.id}/complete`, { data: { completedBy: getSeededParentId() } });
      expect(again.status(), 'a second tick is refused').toBe(409);

      // The tick's Undo takes it back, and the chore returns.
      await undo.click();
      await expect.poll(() => completions(chore.id), { timeout: 15_000 }).toBe(before);
      // Due today again: Undo used to leave it with no due date at all, off
      // the list for good (#1051).
      const back = ((await (await page.request.get('/api/chores')).json()).chores as Array<{ id: string; nextDue: string | null }>).find((c) => c.id === chore.id)!;
      expect(back.nextDue?.slice(0, 10), 'due today again after Undo').toBe(today);
      await expect(mine, 'back on the list after Undo').toBeVisible({ timeout: 15_000 });

      // Manage shows the switches.
      await page.locator('[data-chores-manage]').click();
      await expect(page.getByRole('switch').first()).toBeVisible();
    } finally {
      await page.request.delete(`/api/chores/${chore.id}`);
      await page.request.patch('/api/settings', { data: { key: 'security', value: original } });
    }
  });
  // The plane played only under Manage, grouped by person.
  test('the plane flies when someone ticks their own last chore, whoever else has chores left', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const parentId = getSeededParentId();
    expect((await page.request.post('/api/auth/login', { data: { userId: parentId, pin: PIN } })).ok()).toBe(true);
    // The security setting needs the Settings PIN (#1529).
    expect((await page.request.post('/api/auth/verify-pin', { data: { userId: parentId, pin: PIN } })).ok()).toBe(true);
    const settings = (await (await page.request.get('/api/settings')).json()).settings ?? {};
    const original = settings.security ?? {};
    const today = await householdToday(page);
    const chore = (id: string, title: string, person: { id: string; name: string; color: string }) => ({
      id, title, category: 'cleaning', frequency: 'daily', enabled: true, requiresApproval: false, pointValue: 1,
      createdAt: '2026-01-01T00:00:00.000Z', nextDue: today, assignedTo: person,
    });
    const alex = { id: parentId, name: 'Alex', color: '#2563eb' };
    const emma = { id: '00000000-0000-4000-8000-00000000e33a', name: 'Emma', color: '#10b981' };
    let open = [chore('c1', 'Sweep the porch', alex), chore('c2', 'Fold the towels', alex), chore('c3', 'Feed the fish', emma)];
    await page.route(/\/api\/chores(\?.*)?$/, (route) => route.fulfill({ json: { chores: open } }));
    await page.route(/\/api\/chores\/c\d\/complete$/, (route) => {
      const id = route.request().url().match(/(c\d)\/complete$/)![1];
      open = open.filter((c) => c.id !== id);
      return route.fulfill({ json: { approvedBy: parentId } });
    });
    try {
      await page.request.patch('/api/settings', { data: { key: 'security', value: { ...original, requirePinForEveryChange: false } } });
      await page.goto('/chores');
      const row = (title: string) => page.locator('[data-chores-section="today"] [data-list-row]').filter({ hasText: title });
      const plane = page.locator('.animate-plane-fly');
      await row('Sweep the porch').locator('button').first().click({ timeout: 60_000 });
      await expect(row('Sweep the porch'), 'the first is done').toHaveCount(0, { timeout: 15_000 });
      await expect(plane, 'one chore is still left').toHaveCount(0);
      await row('Fold the towels').locator('button').first().click();
      await expect(plane, 'the last of their own').toBeVisible({ timeout: 4_000 });
      await expect(plane).toContainText('Way to go, Alex!');
      await expect(row('Feed the fish'), "someone else's chore is still open").toBeVisible();
    } finally {
      await page.request.patch('/api/settings', { data: { key: 'security', value: original } });
    }
  });

  // #1107: a daily chore done twice a day stays on the do list after the
  // first tick, showing how many are done, and leaves after the second.
  test('a chore done twice a day stays until its second tick', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    // The security setting needs the Settings PIN (#1529).
    expect((await page.request.post('/api/auth/verify-pin', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    const today = await householdToday(page);
    const title = `Feed the cat ${Date.now()}`;
    const res = await page.request.post('/api/chores', { data: { title, category: 'pets', frequency: 'daily', timesPerDay: 2, pointValue: 0, requiresApproval: false, nextDue: today } });
    expect(res.status()).toBe(201);
    const chore = await res.json();
    try {
      expect(chore.timesPerDay, 'saved').toBe(2);
      const row = page.locator('[data-chores-section="today"] [data-list-row]').filter({ hasText: title });
      await page.goto('/chores');
      await expect(row).toContainText('0 of 2', { timeout: 60_000 });

      expect((await page.request.post(`/api/chores/${chore.id}/complete`, { data: { completedBy: getSeededParentId() } })).ok()).toBe(true);
      await page.reload();
      await expect(row, 'still due after one tick').toContainText('1 of 2', { timeout: 30_000 });

      expect((await page.request.post(`/api/chores/${chore.id}/complete`, { data: { completedBy: getSeededParentId() } })).ok()).toBe(true);
      const third = await page.request.post(`/api/chores/${chore.id}/complete`, { data: { completedBy: getSeededParentId() } });
      expect(third.status(), 'a third tick is refused: done for today').toBe(409);
      await page.reload();
      await expect(page.locator('[data-chores-do]')).toBeVisible({ timeout: 30_000 });
      await expect(row, 'gone after the second tick').toHaveCount(0);
    } finally {
      await page.request.delete(`/api/chores/${chore.id}`);
    }
  });

  // A small tablet cut the title to "Chor…" and broke "8 active" over two lines.
  test('the title and counts fit on a small tablet, with History and Add reminder in the menu', async ({ page }) => {
    for (const width of [768, 800, 960, 1024]) {
      await page.setViewportSize({ width, height: 720 });
      if (width === 768) await page.goto('/chores');
      const header = page.locator('[data-subpage-header]');
      await expect(header.getByText(/^\d+ active$/)).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('[data-chores-add-reminder]')).toHaveCount(width < 1024 ? 0 : 1);
      const m = await header.evaluate((el) => {
        const title = el.querySelector('h1')!;
        const active = [...el.querySelectorAll('h1 ~ span > *')].map((b) => b.getClientRects().length && b.getBoundingClientRect().height);
        return { cut: title.scrollWidth - title.clientWidth, over: el.scrollWidth - el.clientWidth, tallest: Math.max(...active) };
      });
      expect(m.cut, `title cut at ${width}`).toBeLessThanOrEqual(0);
      expect(m.over, `header overflows at ${width}`).toBeLessThanOrEqual(0);
      expect(m.tallest, `counts on one line at ${width}`).toBeLessThan(32);
    }
    await page.setViewportSize({ width: 800, height: 720 });
    await page.getByRole('button', { name: 'More options' }).click();
    await expect(page.getByRole('menuitem', { name: 'History' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Add reminder' })).toBeVisible();
  });

  // #1109: a reminder is added with the chore form in its reminder mode, is
  // saved with no points or approval, shows its time and is Late once that
  // has passed; a tick takes it off the list.
  test('a reminder with a passed time is marked Late, and a tick clears it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    // The security setting needs the Settings PIN (#1529).
    expect((await page.request.post('/api/auth/verify-pin', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    const settings = (await (await page.request.get('/api/settings')).json()).settings ?? {};
    const original = settings.security ?? {};
    const title = `Allergy tablet ${Date.now()}`;
    let id: string | undefined;
    try {
      await page.request.patch('/api/settings', { data: { key: 'security', value: { ...original, requirePinForEveryChange: false } } });
      await page.goto('/chores');
      await page.locator('[data-chores-add-reminder]').click();
      const form = page.getByRole('dialog', { name: 'Add Reminder' });
      await expect(form).toBeVisible({ timeout: 30_000 });
      await expect(form.getByText('Points'), 'no points on a reminder').toHaveCount(0);
      await expect(form.getByText('Requires approval'), 'no approval on a reminder').toHaveCount(0);
      await form.getByPlaceholder(/Allergy tablet/).fill(title);
      await expect(form.getByRole('button', { name: 'Add Reminder' }), 'a time is required').toBeDisabled();
      // Midnight: already passed, whatever the time of day the test runs.
      await form.locator('[data-chore-time]').fill('00:00');
      await form.getByRole('button', { name: 'Add Reminder' }).click();
      await expect(form).toHaveCount(0);

      const saved = ((await (await page.request.get('/api/chores')).json()).chores as Array<{ id: string; title: string; kind: string; pointValue: number; requiresApproval: boolean }>).find((c) => c.title === title);
      expect(saved, 'saved').toBeTruthy();
      id = saved!.id;
      expect({ kind: saved!.kind, pointValue: saved!.pointValue, requiresApproval: saved!.requiresApproval }).toEqual({ kind: 'reminder', pointValue: 0, requiresApproval: false });

      const row = page.locator('[data-chores-section="today"] [data-list-row]').filter({ hasText: title });
      await expect(row).toContainText('12:00 AM', { timeout: 30_000 });
      await expect(row.locator('[data-chore-late]'), 'marked Late').toHaveText('Late');

      await row.locator('button').first().click();
      const who = page.getByRole('dialog', { name: 'Who did it?' });
      const undo = page.getByRole('button', { name: 'Undo' });
      await expect(who.or(undo).first()).toBeVisible({ timeout: 15_000 });
      if (await who.isVisible()) await who.getByRole('button').first().click();
      await expect(page.locator('[data-chores-do]').getByText(title, { exact: true }), 'gone once ticked').toHaveCount(0, { timeout: 15_000 });
    } finally {
      if (id) await page.request.delete(`/api/chores/${id}`);
      await page.request.patch('/api/settings', { data: { key: 'security', value: original } });
    }
  });

  // #996: a pet is added under Family in Settings, a chore can be for it
  // and shows its name, and removing the pet keeps the chore.
  test('a chore for a pet shows the pet, and outlives it', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    // The security setting needs the Settings PIN (#1529).
    expect((await page.request.post('/api/auth/verify-pin', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    await verifySettingsPinViaAPI(page, (await getFirstParent(page)).name);
    const today = await householdToday(page);
    const petName = `Biscuit ${Date.now() % 100000}`;
    const title = `Walk the dog ${Date.now()}`;
    let petId: string | undefined, choreId: string | undefined;
    const pets = async () => ((await (await page.request.get('/api/pets')).json()).pets as Array<{ id: string; name: string; kind: string }>);
    try {
      await page.goto('/settings?section=family');
      await page.locator('[data-pets-add]').click({ timeout: 60_000 });
      const form = page.locator('[data-pet-form]');
      await form.getByLabel("Pet's name").fill(petName);
      await form.getByRole('button', { name: 'Dog' }).click();
      await form.getByRole('button', { name: 'Add Pet' }).click();
      await expect(page.locator(`[data-pet-row="${petName}"]`)).toBeVisible({ timeout: 15_000 });
      const pet = (await pets()).find((p) => p.name === petName)!;
      petId = pet.id;
      expect(pet.kind).toBe('dog');

      await page.goto('/chores');
      await page.getByRole('button', { name: 'Add Chore' }).click({ timeout: 60_000 });
      const dialog = page.getByRole('dialog', { name: 'Add Chore' });
      await dialog.getByPlaceholder('Chore title...').fill(title);
      await dialog.locator('input[type="date"]').fill(today);
      await dialog.locator(`[data-chore-for="${petName}"]`).click();
      await dialog.getByRole('button', { name: 'Add Chore' }).click();
      await expect(dialog).toHaveCount(0);

      const row = page.locator('[data-chores-section="today"] [data-list-row]').filter({ hasText: title });
      await expect(row.locator(`[data-chore-pet="${petName}"]`), 'the pet on its chore').toBeVisible({ timeout: 30_000 });
      const listed = async () => ((await (await page.request.get('/api/chores')).json()).chores as Array<{ id: string; title: string; pet: { id: string } | null }>).find((c) => c.title === title);
      choreId = (await listed())!.id;
      expect((await listed())!.pet?.id).toBe(petId);

      // #856: once done it stays, under Pets, done today, saying who did it
      // and when; the API carries today's ticks for it.
      const fam = await (await page.request.get('/api/family')).json();
      const me = ((fam.members ?? fam) as Array<{ id: string; name: string }>).find((m) => m.id === getSeededParentId())!;
      expect((await page.request.post(`/api/chores/${choreId}/complete`, { data: { completedBy: getSeededParentId() } })).ok()).toBe(true);
      const ticks = ((await (await page.request.get('/api/chores')).json()).chores as Array<{ id: string; todayTicks?: Array<{ at: string; by: { name: string } }> }>).find((c) => c.id === choreId)!.todayTicks;
      expect(ticks?.map((k) => k.by.name)).toEqual([me.name]);
      await page.reload();
      const done = page.locator('[data-chores-section="pets-done"] [data-list-row]').filter({ hasText: title });
      await expect(done, 'kept once done, for the pet').toBeVisible({ timeout: 30_000 });
      await expect(done).toContainText(new RegExp(`${me.name} \\d{1,2}:\\d{2} (AM|PM)`));
      await expect(row, 'no longer due').toHaveCount(0);
      await expect(done.locator('button'), 'a done row is not ticked again').toHaveCount(0);

      // Removing the pet keeps the chore, for no one in particular.
      expect((await page.request.delete(`/api/pets/${petId}`)).ok()).toBe(true);
      petId = undefined;
      const after = await listed();
      expect(after, 'the chore stays').toBeTruthy();
      expect(after!.pet).toBeNull();
    } finally {
      if (choreId) await page.request.delete(`/api/chores/${choreId}`);
      if (petId) await page.request.delete(`/api/pets/${petId}`);
    }
  });

  test('the do list follows Group by under Manage (#985)', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    // The security setting needs the Settings PIN (#1529).
    expect((await page.request.post('/api/auth/verify-pin', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    const fam = await (await page.request.get('/api/family')).json();
    const [a, b] = ((fam.members ?? fam) as Array<{ id: string; name: string }>).filter((m) => m.id);
    if (!a || !b) throw new Error('needs two seeded members');
    const today = await householdToday(page);
    const stamp = Date.now();
    const made: string[] = [];
    const make = async (title: string, who: string) => {
      const res = await page.request.post('/api/chores', { data: { title, category: 'cleaning', frequency: 'weekly', pointValue: 1, requiresApproval: false, nextDue: today, assignedTo: who } });
      expect(res.status()).toBe(201);
      made.push((await res.json()).id);
    };
    const forA = `Fold towels ${stamp}`, forB = `Sweep porch ${stamp}`;
    try {
      await make(forA, a.id);
      await make(forB, b.id);
      await page.goto('/chores');
      await expect(page.locator('[data-chores-do]')).toBeVisible({ timeout: 60_000 });
      await expect(page.locator('[data-chores-person]'), 'one list by default').toHaveCount(0);

      // Group by Person under Manage, then back to the do list.
      await page.locator('[data-chores-manage]').click();
      // Each category in the filter wears its row's emoji, so the checkmark
      // column does not read as a gap before the name (#1499).
      await page.getByRole('button', { name: /^Category/ }).click();
      for (const [name, emoji] of [['Cleaning', '🧹'], ['Laundry', '🧺'], ['Trash', '🗑️']]) {
        await expect(page.getByRole('menuitemcheckbox', { name: new RegExp(`${name}$`) }).getByRole('img', { name: emoji })).toBeVisible();
      }
      await page.keyboard.press('Escape');
      await page.getByRole('button', { name: /^Group/ }).click();
      await page.getByRole('menuitemcheckbox', { name: 'Person' }).click();
      await page.locator('[data-chores-manage]').click();

      const blockA = page.locator(`[data-chores-person="${a.id}"]`);
      const blockB = page.locator(`[data-chores-person="${b.id}"]`);
      await expect(blockA.getByRole('heading', { name: a.name })).toBeVisible();
      await expect(blockA.locator('[data-chores-section="today"]').getByText(forA)).toBeVisible();
      await expect(blockA.getByText(forB)).toHaveCount(0);
      await expect(blockB.locator('[data-chores-section="today"]').getByText(forB)).toBeVisible();
      await expect(blockB.getByText(forA)).toHaveCount(0);
      await expect(blockA.locator('[data-list-row]').filter({ hasText: forA }), 'no name repeated under its heading').not.toContainText(a.name);
      // Side by side on a wide screen (#1051), not stacked in one column.
      const ra = (await blockA.boundingBox())!, rb = (await blockB.boundingBox())!;
      expect(Math.abs(ra.y - rb.y), 'two people on one top line').toBeLessThanOrEqual(2);
      expect(Math.abs(ra.x - rb.x), 'in different columns').toBeGreaterThan(200);

      // None: the single list again.
      await page.locator('[data-chores-manage]').click();
      await page.getByRole('button', { name: /^Group/ }).click();
      await page.getByRole('menuitemcheckbox', { name: 'None' }).click();
      await page.locator('[data-chores-manage]').click();
      await expect(page.locator('[data-chores-person]')).toHaveCount(0);
      await expect(page.locator('[data-chores-section="today"]').getByText(forA)).toBeVisible();
    } finally {
      for (const id of made) await page.request.delete(`/api/chores/${id}`);
    }
  });
  // #1185: a round can be postponed by a day or a week from the Do list, and
  // skipped with a parent's PIN. The chore keeps its usual repeat, a skip
  // earns nothing, and History says which happened and who did it.
  test('a round postponed a day moves to Tomorrow, and a skip sends it to its next normal day', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    expect((await page.request.post('/api/auth/login', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    // The security setting needs the Settings PIN (#1529).
    expect((await page.request.post('/api/auth/verify-pin', { data: { userId: getSeededParentId(), pin: PIN } })).ok()).toBe(true);
    const today = await householdToday(page);
    const addDays = (key: string, n: number) => {
      const d = new Date(`${key}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + n);
      return d.toISOString().slice(0, 10);
    };
    const weekday = String(new Date(`${today}T12:00:00Z`).getUTCDay());
    const title = `Take out the bins ${Date.now()}`;
    const created = await page.request.post('/api/chores', {
      data: { title, category: 'trash', frequency: 'weekly', startDay: weekday, pointValue: 4, requiresApproval: false, nextDue: today },
    });
    expect(created.status()).toBe(201);
    const chore = await created.json();
    const stored = async () => ((await (await page.request.get('/api/chores?includeFuture=true')).json()).chores as Array<{ id: string; nextDue?: string; roundDue?: string }>)
      .find((c) => c.id === chore.id)!;
    const completions = async () => ((await (await page.request.get('/api/chores/completions?days=2&limit=100')).json()).completions as Array<{ choreId: string }>)
      .filter((c) => c.choreId === chore.id).length;
    // The sign-in prompt may ask who first; the signed-in parent is the answer.
    const pick = async (item: string) => {
      await page.getByRole('button', { name: `More for ${title}` }).click();
      await page.getByRole('menuitem', { name: item }).click();
      const who = page.getByRole('dialog');
      if (await who.isVisible().catch(() => false)) await who.getByRole('button').first().click();
    };
    try {
      await page.goto('/chores');
      const inSection = (id: string) => page.locator(`[data-chores-section="${id}"] [data-list-row]`).filter({ hasText: title });
      await expect(inSection('today')).toBeVisible({ timeout: 60_000 });

      await pick('Postpone a day');
      await expect(inSection('tomorrow'), 'under Tomorrow once postponed').toBeVisible({ timeout: 15_000 });
      await expect(inSection('tomorrow')).toContainText('Postponed');
      await expect(inSection('today')).toHaveCount(0);
      expect(await stored()).toMatchObject({ nextDue: addDays(today, 1), roundDue: today });

      await pick('Skip this round');
      await expect.poll(async () => (await stored()).nextDue?.slice(0, 10), { timeout: 15_000 }).toBe(addDays(today, 7));
      expect((await stored()).roundDue, 'the postpone is cleared').toBeUndefined();
      await expect(inSection('later'), 'next week, on its normal day').toBeVisible({ timeout: 15_000 });
      expect(await completions(), 'a skip earns nothing').toBe(0);

      await page.getByRole('button', { name: /History/i }).click();
      const history = page.locator('[data-chore-round]').filter({ hasText: title });
      await expect(history.filter({ hasText: 'Skipped' })).toBeVisible({ timeout: 15_000 });
      await expect(history.filter({ hasText: 'Postponed to' })).toBeVisible();
    } finally {
      await page.request.delete(`/api/chores/${chore.id}`);
    }
  });
});
