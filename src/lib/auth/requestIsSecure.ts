import type { NextRequest } from 'next/server';

/** Cookies are marked secure only when the request arrived over TLS, itself or at a proxy. */
export function requestIsSecure(request: NextRequest): boolean {
  return (
    request.nextUrl.protocol === 'https:' ||
    request.headers.get('x-forwarded-proto') === 'https'
  );
}
