'use client';

import { useMemo } from 'react';
import { useHydrated } from '@/lib/hooks/useStoredValue';

const PROBE_COOKIE = 'prism-cookie-probe';

/**
 * Writes a throwaway cookie and reads it back. `navigator.cookieEnabled` alone
 * stays true in some browsers that still drop the cookie.
 */
function cookiesAreBlocked(): boolean {
  if (!navigator.cookieEnabled) return true;
  document.cookie = `${PROBE_COOKIE}=1; path=/; SameSite=Lax`;
  const stored = document.cookie.includes(`${PROBE_COOKIE}=1`);
  document.cookie = `${PROBE_COOKIE}=; path=/; SameSite=Lax; max-age=0`;
  return !stored;
}

/**
 * Says why a PIN is asked for again and again: the session lives in a cookie,
 * so a browser that blocks cookies accepts the PIN and then forgets it (#1641).
 * Renders nothing when cookies work.
 */
export function CookiesBlockedNotice() {
  const hydrated = useHydrated();
  // A server render has no browser to ask.
  const blocked = useMemo(() => hydrated && cookiesAreBlocked(), [hydrated]);
  if (!blocked) return null;

  return (
    <p
      role="alert"
      data-testid="cookies-blocked"
      className="mb-2 rounded-lg border border-destructive/50 bg-destructive/10 px-2 py-1.5 text-xs leading-snug text-foreground"
    >
      This browser is blocking cookies, so Prism can&apos;t keep you signed in. Allow cookies for
      this site to fix it.
    </p>
  );
}
