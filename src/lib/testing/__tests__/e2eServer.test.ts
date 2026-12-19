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
    // Loading the preload replaces http.createServer, and core modules are
    // shared by every test file in a jest worker, so put it back: left patched,
    // e2eKeepAlive.test.ts failed whenever it ran after this file.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const http = require('http');
    const original = http.createServer;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      expect(KEEP_ALIVE_MS).toBe(require(join(ROOT, 'e2e/keep-alive.js')).KEEP_ALIVE_MS);
    } finally {
      http.createServer = original;
    }
  });

  it('is what Playwright starts', () => {
    expect(readFileSync(join(ROOT, 'playwright.config.ts'), 'utf8')).toMatch(/command:\s*e2eServerCommand\(process\.env, port\)/);
  });

  // #1534: one build job makes the app and each browser job downloads it,
  // instead of four jobs building the same tree.
  it('is built once in CI, and each browser job downloads it before its specs', () => {
    const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
    const job = (name: string) => ci.split(new RegExp(`^  ${name}:`, 'm'))[1]?.split(/^  [a-z0-9-]+:$/m)[0] ?? '';
    expect(job('build')).toMatch(/run: npm run build\b/);
    expect(job('build')).toMatch(/upload-artifact@[\s\S]*name: next-build[\s\S]*include-hidden-files: true/);
    // The emoji images are copied into public/ by the build and are not in git,
    // so they travel with the build or every emoji is missing in the browser jobs.
    expect(job('build')).toMatch(/name: next-build\n\s+path: \|\n[\s\S]*?public\/twemoji\//);
    for (const name of ['e2e-modality', 'e2e-pages', 'visual-regression']) {
      const body = job(name);
      expect({ name, builds: /npm run build/.test(body) }).toEqual({ name, builds: false });
      expect({ name, needsBuild: /needs: \[[^\]]*\bbuild\b/.test(body) }).toEqual({ name, needsBuild: true });
      const download = body.search(/download-artifact@[0-9a-f]{40}  # v\d+\.\d+\.\d+\n\s+with:\n\s+name: next-build\n\s+path: \.\n/);
      expect({ name, downloads: download >= 0 }).toEqual({ name, downloads: true });
      expect(download).toBeLessThan(body.indexOf('npx playwright test'));
    }
  });
});
