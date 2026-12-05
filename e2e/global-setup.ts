import { chromium, type FullConfig } from '@playwright/test';
import { warmUpPlan, WARM_UP_PAGE_MS } from '../src/lib/testing/e2eWarmUp';
import { getSeededParentId } from './helpers/auth';
import { waitForQuiet } from './helpers/network';

/**
 * Global setup: open the pages the first tests use, so no test waits on a cold
 * compile (see src/lib/testing/e2eWarmUp.ts). Playwright starts the web server
 * before this runs. On CI only, unless E2E_WARM_UP says otherwise. A page
 * that fails to settle is logged, never thrown: the tests still run.
 */
export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0]?.use.baseURL;
  const plan = warmUpPlan(process.env);
  if (!baseURL || plan.signedOut.length + plan.signedIn.length === 0) return;

  const started = Date.now();
  const browser = await chromium.launch();
  const page = await browser.newPage({ baseURL, viewport: { width: 1920, height: 1080 } });
  const visit = async (path: string) => {
    const t = Date.now();
    try {
      await page.goto(path, { timeout: WARM_UP_PAGE_MS });
      await waitForQuiet(page, { timeout: WARM_UP_PAGE_MS });
      console.log(`[global-setup] Warmed ${path} in ${Math.round((Date.now() - t) / 1000)}s.`);
    } catch (err) {
      console.warn(`[global-setup] ${path} did not settle:`, err instanceof Error ? err.message.split('\n')[0] : err);
    }
  };
  try {
    for (const path of plan.signedOut) await visit(path);
    if (plan.signedIn.length) {
      const res = await page.request.post('/api/auth/login', {
        data: { userId: getSeededParentId(), pin: process.env.E2E_PIN || '1234' },
        timeout: WARM_UP_PAGE_MS,
      });
      if (res.ok()) for (const path of plan.signedIn) await visit(path);
      else console.warn(`[global-setup] Could not sign in to warm up (${res.status()}).`);
    }
  } catch (err) {
    console.warn('[global-setup] Warm-up stopped:', err instanceof Error ? err.message.split('\n')[0] : err);
  } finally {
    await browser.close();
  }
  console.log(`[global-setup] Warm-up took ${Math.round((Date.now() - started) / 1000)}s.`);
}
