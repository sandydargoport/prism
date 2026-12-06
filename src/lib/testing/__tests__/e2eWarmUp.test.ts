/**
 * The browser tests run on `next dev`, which compiles each page and route the
 * first time it is asked for; the first test in a CI run timed out waiting on
 * those compiles, and a rerun passed. Global setup now opens the pages the
 * first tests use before any test starts.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { warmUpPlan, WARM_UP_PAGE_MS } from '../e2eWarmUp';

const ROOT = join(__dirname, '..', '..', '..', '..');

describe('warmUpPlan', () => {
  it('opens the sign-in page, then the dashboard and the busiest pages signed in', () => {
    expect(warmUpPlan({ CI: 'true', E2E_SERVER: 'dev', E2E_HAS_TEST_DB: '1' })).toEqual({
      signedOut: ['/login'],
      signedIn: ['/', '/calendar', '/settings'],
    });
  });

  it('stays signed out without the seeded test database', () => {
    expect(warmUpPlan({ CI: 'true', E2E_SERVER: 'dev' })).toEqual({ signedOut: ['/login'], signedIn: [] });
  });

  it('runs only on CI unless asked: E2E_WARM_UP=1 on, E2E_WARM_UP=0 off', () => {
    const none = { signedOut: [], signedIn: [] };
    expect(warmUpPlan({ E2E_HAS_TEST_DB: '1' })).toEqual(none);
    expect(warmUpPlan({ CI: 'true', E2E_SERVER: 'dev', E2E_WARM_UP: '0', E2E_HAS_TEST_DB: '1' })).toEqual(none);
    expect(warmUpPlan({ E2E_WARM_UP: '1' }).signedOut).toEqual(['/login']);
  });

  it('skips a production build on CI: it has nothing to compile', () => {
    expect(warmUpPlan({ CI: 'true', E2E_HAS_TEST_DB: '1' })).toEqual({ signedOut: [], signedIn: [] });
  });

  it('gives a cold page longer than a test gets (30s)', () => {
    expect(WARM_UP_PAGE_MS).toBeGreaterThan(30_000);
  });
});

describe('wiring', () => {
  it('Playwright runs the warm-up before the tests', () => {
    expect(readFileSync(join(ROOT, 'playwright.config.ts'), 'utf8')).toMatch(/globalSetup:\s*'\.\/e2e\/global-setup\.ts'/);
    const setup = readFileSync(join(ROOT, 'e2e', 'global-setup.ts'), 'utf8');
    expect(setup).toMatch(/warmUpPlan\(process\.env\)/);
    expect(setup).toMatch(/waitForQuiet\(page/);
  });
});
