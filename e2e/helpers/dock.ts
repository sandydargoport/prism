import { expect, type Page } from '@playwright/test';

/**
 * Bring the dock up, as a person would (#1446). On the wall it rests out of
 * sight: a tap shows the Menu tab (and presses nothing), and the tab opens the
 * dock. A dock already on screen, as on every other page, is left as it is.
 */
export async function openDock(page: Page, opts: { touch?: boolean } = {}): Promise<void> {
  const dock = page.locator('nav[data-dock]');
  await dock.waitFor({ state: 'attached', timeout: 60_000 });
  if ((await dock.getAttribute('aria-hidden')) !== 'true') return;
  const tab = page.locator('[data-dock-menu]');
  if (!(await tab.isVisible())) {
    const v = page.viewportSize() ?? { width: 1280, height: 720 };
    if (opts.touch) await page.touchscreen.tap(v.width / 2, v.height / 2);
    else await page.mouse.click(v.width / 2, v.height / 2);
    await expect(tab).toBeVisible();
  }
  if (opts.touch) await tab.tap();
  else await tab.click();
  await expect(dock).not.toHaveAttribute('aria-hidden', 'true');
}
