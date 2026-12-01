import { test, expect } from '@playwright/test';
import { loginViaAPI, logout, getFirstParent, FamilyMember } from './helpers/auth';
import { waitForQuiet } from './helpers/network';

test.describe('Calendar Notes', () => {
  let parent: FamilyMember;

  test.beforeAll(async ({ browser }) => {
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

  // The notes column is a row in the View options menu, in Day and List only.
  const viewOptions = (page: import('@playwright/test').Page) =>
    page.getByRole('button', { name: 'View options' });
  const notesRow = (page: import('@playwright/test').Page) =>
    page.getByRole('button', { name: 'Notes column' });

  test('Day view offers the notes column in View options', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('prism-calendar-view-type', 'day'));
    await page.goto('/calendar');
    await waitForQuiet(page);

    await viewOptions(page).click();
    await expect(notesRow(page)).toBeVisible({ timeout: 10000 });
  });

  test('turning on the notes column shows an editable note beside the day', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('prism-calendar-view-type', 'day'));
    await page.goto('/calendar');
    await waitForQuiet(page);

    const editor = page.locator('[contenteditable="true"][data-placeholder]');
    await expect(editor).toHaveCount(0);

    await viewOptions(page).click();
    await notesRow(page).click();
    await page.keyboard.press('Escape');

    await expect(editor.first()).toBeVisible({ timeout: 5000 });
  });

  test('calendar notes API returns expected shape', async ({ page }) => {
    const today = new Date().toISOString().split('T')[0];
    const apiRes = await page.request.get(`/api/calendar-notes?from=${today}&to=${today}`);
    expect(apiRes.ok()).toBeTruthy();

    const data = await apiRes.json();
    expect(data).toHaveProperty('notes');
    expect(Array.isArray(data.notes)).toBe(true);
  });

  test('upsert and delete a calendar note via API', async ({ page }) => {
    const today = new Date().toISOString().split('T')[0];
    const testContent = `E2E Note ${Date.now()}`;

    // Upsert a note
    const upsertRes = await page.request.put('/api/calendar-notes', {
      data: { date: today, content: testContent },
    });
    expect(upsertRes.ok()).toBeTruthy();
    const upserted = await upsertRes.json();
    expect(upserted.note).toBeTruthy();
    expect(upserted.note.content).toBe(testContent);
    expect(upserted.note.date).toBe(today);

    // Verify it appears in GET
    const getRes = await page.request.get(`/api/calendar-notes?from=${today}&to=${today}`);
    const getData = await getRes.json();
    const found = getData.notes.find((n: { date: string }) => n.date === today);
    expect(found).toBeTruthy();
    expect(found.content).toBe(testContent);

    // Delete by sending empty content
    const deleteRes = await page.request.put('/api/calendar-notes', {
      data: { date: today, content: '' },
    });
    expect(deleteRes.ok()).toBeTruthy();
    const deleteData = await deleteRes.json();
    expect(deleteData.deleted).toBe(true);

    // Verify it's gone
    const verifyRes = await page.request.get(`/api/calendar-notes?from=${today}&to=${today}`);
    const verifyData = await verifyRes.json();
    const gone = verifyData.notes.find((n: { date: string; content: string }) =>
      n.date === today && n.content === testContent
    );
    expect(gone).toBeFalsy();
  });

  test('calendar notes require date range params', async ({ page }) => {
    // Missing params should return 400
    const apiRes = await page.request.get('/api/calendar-notes');
    expect(apiRes.status()).toBe(400);
  });

  test('Month view does not offer the notes column', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('prism-calendar-view-type', 'month'));
    await page.goto('/calendar');
    await waitForQuiet(page);

    await viewOptions(page).click();
    // The menu is open (Grid lines is in every view), and has no notes row.
    await expect(page.getByRole('button', { name: 'Grid lines' })).toBeVisible({ timeout: 10000 });
    await expect(notesRow(page)).toHaveCount(0);
  });
});
