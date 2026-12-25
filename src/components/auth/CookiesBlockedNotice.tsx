'use client';

import { useSyncExternalStore } from 'react';

export const COOKIES_BLOCKED_MESSAGE =
  "This browser is blocking cookies, so Prism can't keep you signed in. Allow cookies for this site to fix it.";

/**
 * Returns true when this browser refuses cookies (either via navigator.cookieEnabled
 * or by dropping a short-lived same-site probe cookie).
 */
export function areCookiesBlocked(): boolean {
  if (typeof document === 'undefined' || typeof navigator === 'undefined') {
    return false;
  }
  if (navigator.cookieEnabled === false) {
    return true;
  }
  const probe = '__prism_cookie_probe';
  try {
    document.cookie = `${probe}=1; path=/; SameSite=Lax`;
    const ok = document.cookie.includes(`${probe}=1`);
    document.cookie = `${probe}=; path=/; max-age=0; SameSite=Lax`;
    return !ok;
  } catch {
    return true;
  }
}

const subscribeNoop = () => () => {};
const getServerSnapshot = () => false;

export function CookiesBlockedNotice({ className }: { className?: string }) {
  const blocked = useSyncExternalStore(subscribeNoop, areCookiesBlocked, getServerSnapshot);

  if (!blocked) return null;

  return (
    <p
      role="alert"
      data-testid="cookies-blocked-notice"
      className={
        className ??
        'mb-2 rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-xs leading-snug text-destructive'
      }
    >
      {COOKIES_BLOCKED_MESSAGE}
    </p>
  );
}
