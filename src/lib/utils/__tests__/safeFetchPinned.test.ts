/**
 * #1530: safeFetch connects to the address it checked. The name used here
 * does not exist in DNS, so the request can only reach the local server if
 * the connection used the checked address instead of looking the name up
 * again.
 */
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { safeFetch } from '../safeFetch';

let server: http.Server;
let port: number;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(`host=${req.headers.host}`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

it('reaches the checked address under the original name, with no second lookup', async () => {
  const resolveHost = jest.fn(async () => ['127.0.0.1']);
  const res = await safeFetch(
    `http://pinned-name.invalid:${port}/`,
    {},
    { isProduction: false, allowedInternalHosts: ['127.0.0.1'], resolveHost },
  );
  expect(res.status).toBe(200);
  expect(await res.text()).toBe(`host=pinned-name.invalid:${port}`);
  expect(resolveHost).toHaveBeenCalledTimes(1);
});
