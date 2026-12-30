import { test, expect, type Page } from './helpers/test';
import { waitForQuiet } from './helpers/network';

/**
 * A screen's Keep the screen on setting (#1712), with the browser's own wake
 * lock: the page holds one when it is on, and never asks when it is off.
 */
async function open(page: Page, setting: string | null) {
  // A headless browser refuses the lock unless told otherwise; Chrome on a device gives it without asking.
  await page.context().grantPermissions(['screen-wake-lock']);
  await page.addInitScript((value) => {
    if (value !== null) window.localStorage.setItem('prism-keep-screen-on', value);
    const locks: WakeLockSentinel[] = [];
    Object.assign(window, { __locks: locks });
    const real = navigator.wakeLock.request.bind(navigator.wakeLock);
    navigator.wakeLock.request = async (type) => {
      const lock = await real(type);
      locks.push(lock);
      return lock;
    };
  }, setting);
  await page.goto('/login');
  await waitForQuiet(page);
}
const held = (page: Page) => page.evaluate(() =>
  (window as unknown as { __locks: WakeLockSentinel[] }).__locks.filter((l) => !l.released).length);

test('on: the page holds the screen on, and again after a reload', async ({ page }) => {
  await open(page, 'true');
  await expect.poll(() => held(page)).toBe(1);
  await page.reload();
  await expect.poll(() => held(page)).toBe(1);
});

test('off, as it starts: the page does not hold the screen on', async ({ page }) => {
  await open(page, null);
  await page.waitForTimeout(500);
  expect(await held(page)).toBe(0);
});
