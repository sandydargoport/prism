import { test, expect, type Page } from './helpers/test';
import { waitForQuiet } from './helpers/network';

/**
 * A screen's Full screen setting (#1709): the first tap after a page loads
 * goes full screen when it is on, and nothing does when it is off.
 */
async function open(page: Page, setting: string | null) {
  if (setting !== null) await page.addInitScript((v) => window.localStorage.setItem('prism-full-screen', v), setting);
  await page.goto('/login');
  await waitForQuiet(page);
}
const isFull = (page: Page) => page.evaluate(() => document.fullscreenElement === document.documentElement);

test('on: a tap goes full screen, and again after a reload', async ({ page }) => {
  await open(page, 'true');
  expect(await isFull(page), 'not before a tap').toBe(false);
  await page.mouse.click(5, 5);
  await expect.poll(() => isFull(page)).toBe(true);

  await page.reload();
  await waitForQuiet(page);
  await page.mouse.click(5, 5);
  await expect.poll(() => isFull(page)).toBe(true);
});

test('off, as it starts: a tap leaves the page as it is', async ({ page }) => {
  await open(page, null);
  await page.mouse.click(5, 5);
  await page.waitForTimeout(500);
  expect(await isFull(page)).toBe(false);
});
