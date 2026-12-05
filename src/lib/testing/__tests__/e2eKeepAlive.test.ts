/**
 * @jest-environment node
 */

/**
 * Playwright's API requests reuse idle keep-alive connections, and Node closes
 * an idle one after 5 seconds, so a request sent just as the test server
 * closed it failed with "read ECONNRESET" now and then on CI. The test server
 * is started with e2e/keep-alive.js preloaded, which keeps idle connections
 * for 10 minutes.
 */
import http from 'http';
import type { AddressInfo, Socket } from 'net';
import { readFileSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '..', '..', '..', '..');

/** Opens one keep-alive connection, leaves it idle `idleMs`, and says whether the server closed it. */
async function closedWhileIdle(server: http.Server, idleMs: number): Promise<boolean> {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  const agent = new http.Agent({ keepAlive: true, maxSockets: 1 });
  try {
    const socket = await new Promise<Socket>((resolve, reject) => {
      const req = http.get({ host: '127.0.0.1', port, agent }, (res) => { res.resume(); res.on('end', () => resolve(req.socket as Socket)); });
      req.on('error', reject);
    });
    let closed = false;
    socket.on('close', () => { closed = true; });
    await new Promise((r) => setTimeout(r, idleMs));
    return closed;
  } finally {
    agent.destroy();
    await new Promise((r) => server.close(r));
  }
}

describe('the browser-test server keeps idle connections', () => {
  const original = http.createServer;
  afterEach(() => { http.createServer = original; jest.resetModules(); });

  it('without the preload, Node closes an idle connection after 5 seconds (checked at 7.5)', async () => {
    expect(await closedWhileIdle(http.createServer((_q, s) => s.end('ok')), 7_500)).toBe(true);
  }, 20_000);

  it('with e2e/keep-alive.js, the connection is still open after 7.5 seconds', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { KEEP_ALIVE_MS } = require(join(ROOT, 'e2e', 'keep-alive.js'));
    expect(KEEP_ALIVE_MS).toBe(600_000);
    expect(await closedWhileIdle(http.createServer((_q, s) => s.end('ok')), 7_500)).toBe(false);
  }, 20_000);

  it('Playwright starts its test server with the preload', () => {
    expect(readFileSync(join(ROOT, 'playwright.config.ts'), 'utf8')).toMatch(/NODE_OPTIONS:[^\n]*--require \$\{resolve\(__dirname, 'e2e\/keep-alive\.js'\)\}/);
  });
});
