import { usesDevServer } from './e2eServer';

/**
 * Warm the dev server before the browser tests start, when they run on one
 * (E2E_SERVER=dev; see e2eServer.ts).
 *
 * The browser tests run on `next dev`, which compiles a page, its client code
 * and each API route the first time they are asked for. On CI the first test
 * in a run often waited on those compiles, and on the hot updates they set
 * off, until it timed out; a rerun passed. Global setup now opens the pages
 * the first tests use, in a browser, and waits until nothing is loading.
 *
 * Compiling every route up front was tried and is too heavy: the dev server
 * already holds about 2.3 GB idle, and compiling 35 pages took it past 4.5 GB.
 */

/**
 * The pages to open, signed out first, then signed in. On CI against the dev
 * server only: a production build has nothing to compile, and a local run of a
 * few specs would pay for pages it never uses. E2E_WARM_UP=1 turns it on,
 * E2E_WARM_UP=0 off.
 */
export function warmUpPlan(env: Record<string, string | undefined>): { signedOut: string[]; signedIn: string[] } {
  const on = env.E2E_WARM_UP ? env.E2E_WARM_UP === '1' : !!env.CI && usesDevServer(env);
  if (!on) return { signedOut: [], signedIn: [] };
  return {
    signedOut: ['/login'],
    // Signing in needs the seeded test database.
    signedIn: env.E2E_HAS_TEST_DB === '1' ? ['/', '/calendar', '/settings'] : [],
  };
}

/** How long one page may take to settle while it compiles for the first time. */
export const WARM_UP_PAGE_MS = 180_000;
