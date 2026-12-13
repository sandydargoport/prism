/**
 * The origin a route uses to call another route on this same server.
 *
 * Always loopback on the port this server listens on. BASE_URL is the public
 * address (OAuth redirects), and the request's host and port come from the
 * caller. A self-call carries the caller's cookie, so nothing about where it
 * goes may come from the request.
 *
 * PORT is set by the image, and by Next itself for `next dev -p` and
 * `next start -p`.
 */
export function selfOrigin(): string {
  return `http://127.0.0.1:${process.env.PORT || '3000'}`;
}
