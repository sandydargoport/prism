import { test, expect } from './helpers/test';

/**
 * A screen whose server stops answering shows "Reconnecting to Prism" and
 * opens the page by itself when the server is back (#1708). Needs the built
 * app: there is no service worker in development.
 */
test.skip(process.env.E2E_SERVER === 'dev', 'no service worker in development');
test.use({ serviceWorkers: 'allow' });

test('a page load the server does not answer reconnects by itself', async ({ page, context }) => {
  await page.goto('/login');
  // Ready only once every file it saves is in, the reconnecting page included.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r, { once: true }));
    }
  });

  await context.setOffline(true);
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Reconnecting to Prism' })).toBeVisible();
  // Still down: it stays, and does not fall through to the browser's error page.
  await page.waitForTimeout(3_000);
  await expect(page.getByRole('heading', { name: 'Reconnecting to Prism' })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByRole('heading', { name: 'Reconnecting to Prism' })).toHaveCount(0, { timeout: 20_000 });
  await expect(page).toHaveURL(/\/login/);
  await expect(page.locator('body')).not.toBeEmpty();
});
