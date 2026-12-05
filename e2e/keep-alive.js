/**
 * Preloaded into the browser-test dev server (playwright.config.ts).
 *
 * Node closes an idle keep-alive connection after 5 seconds. Playwright's API
 * requests reuse idle connections, and one sent just as the server closed it
 * failed with "read ECONNRESET": on CI that broke a login, a layout create or
 * a cleanup delete now and then. The test server keeps idle connections for
 * 10 minutes instead, longer than any test leaves one idle.
 */
// A plain CommonJS file: Node preloads it with --require, outside the build.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const http = require('http');

const KEEP_ALIVE_MS = 10 * 60 * 1000;
const createServer = http.createServer;

http.createServer = function patchedCreateServer(...args) {
  const server = createServer.apply(this, args);
  server.keepAliveTimeout = KEEP_ALIVE_MS;
  return server;
};

module.exports = { KEEP_ALIVE_MS };
