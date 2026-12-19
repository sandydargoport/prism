/**
 * Maintenance (#1444): the page reached from More lists reminders, adds one,
 * marks it done (which moves its next due date on) and deletes it.
 */
import { test, expect } from '@playwright/test';
import { loginViaAPI, logout, getFirstParent, FamilyMember } from './helpers/auth';
import { openDock } from './helpers/dock';
import { waitForQuiet } from './helpers/network';

const TITLE = `E2E Maintenance ${Date.now()}`;

test.describe('Maintenance page', () => {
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
    const res = await page.request.get('/api/maintenance');
    const { reminders } = await res.json() as { reminders: { id: string; title: string }[] };
    for (const r of reminders.filter((x) => x.title === TITLE)) {
      await page.request.delete(`/api/maintenance/${r.id}`);
    }
    await logout(page);
  });

  test('add, mark done and delete a reminder', async ({ page }) => {
    await page.goto('/maintenance');
    await waitForQuiet(page);

    await page.getByRole('button', { name: 'Add reminder' }).first().click();
    const modal = page.getByRole('dialog', { name: 'Add reminder' });
    await expect(modal).toBeVisible();
    await modal.getByLabel('What').fill(TITLE);
    await modal.getByLabel('Repeats').selectOption('quarterly');
    // Due today, so it starts as due.
    await modal.getByRole('button', { name: 'Save' }).click();
    await expect(modal).not.toBeVisible();

    const row = page.locator('[data-maintenance-row]', { hasText: TITLE });
    await expect(row).toContainText('Due today');
    await expect(row).toContainText('Every 3 months');

    await row.locator('[data-maintenance-done]').click();
    // Three months on from today.
    await expect(row).toContainText(/Due in (8\d|9\d) days/);

    await row.getByRole('button', { name: `Edit ${TITLE}` }).click();
    await page.getByRole('dialog', { name: 'Edit reminder' }).getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: /Continue|Delete/ }).click();
    await expect(page.locator('[data-maintenance-row]', { hasText: TITLE })).toHaveCount(0);
  });

  test('More offers Maintenance', async ({ page }) => {
    await page.goto('/');
    await waitForQuiet(page);
    await openDock(page);
    await page.locator('nav[data-dock] [data-dock-more]').click();
    await page.locator('[data-dock-more-panel]').getByRole('link', { name: 'Maintenance' }).click();
    await expect(page).toHaveURL(/\/maintenance$/);
  });
});
