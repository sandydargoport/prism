/**
 * The origin a route uses to call another route on this same server.
 *
 * Always loopback: BASE_URL is the public address (OAuth redirects), and the
 * request's own host comes from its Host header, which behind a reverse proxy
 * is the public name and can be set by the caller. A self-call carries the
 * caller's cookie, so it must not leave the machine.
 *
 * The port is the one the server listens on (PORT, set by the image), else
 * the port the request arrived on (a dev or test server started with -p),
 * else 3000.
 */
export function selfOrigin(requestUrl: string): string {
  const port = process.env.PORT || new URL(requestUrl).port || '3000';
  return `http://127.0.0.1:${port}`;
}
