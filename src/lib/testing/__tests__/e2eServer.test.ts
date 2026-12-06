/**
 * The browser tests run against a production build unless E2E_SERVER=dev.
 * On `next dev` a full run grew the server to about 4.3 GB and the first test
 * to open a page waited on its compile; `next start` peaked at 0.46 GB.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { e2eServerCommand, KEEP_ALIVE_MS, usesDevServer } from '../e2eServer';

const ROOT = join(__dirname, '../../../..');

describe('the browser-test server', () => {
  it('is a production build by default, on the port given', () => {
    expect(usesDevServer({})).toBe(false);
    expect(e2eServerCommand({}, '3101')).toBe(`npm run start -- -p 3101 -H localhost --keepAliveTimeout ${KEEP_ALIVE_MS}`);
  });

  it('is the webpack dev server with E2E_SERVER=dev', () => {
    expect(usesDevServer({ E2E_SERVER: 'dev' })).toBe(true);
    expect(e2eServerCommand({ E2E_SERVER: 'dev' }, '3000')).toBe('npm run dev:webpack -- -p 3000 -H localhost');
  });

  it('keeps idle connections as long as the dev server preload does', () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    expect(KEEP_ALIVE_MS).toBe(require(join(ROOT, 'e2e/keep-alive.js')).KEEP_ALIVE_MS);
  });

  it('is what Playwright starts', () => {
    expect(readFileSync(join(ROOT, 'playwright.config.ts'), 'utf8')).toMatch(/command:\s*e2eServerCommand\(process\.env, port\)/);
  });

  it('is built before each CI browser job runs its specs', () => {
    const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
    for (const job of ['e2e-modality', 'e2e-pages', 'visual-regression']) {
      const body = ci.split(new RegExp(`^  ${job}:`, 'm'))[1]?.split(/^  [a-z0-9-]+:$/m)[0] ?? '';
      expect({ job, builds: /run: npm run build\b/.test(body) }).toEqual({ job, builds: true });
      expect(body.indexOf('npm run build')).toBeLessThan(body.indexOf('npx playwright test'));
    }
  });
});
