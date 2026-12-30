'use client';

import { useEffect } from 'react';

/**
 * Registers public/sw.js, which shows "Reconnecting to Prism" for a page the
 * server does not answer (#1708). Browsers offer service workers only on https
 * and localhost; elsewhere serverBack() covers the reloads Prism starts.
 */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || process.env.NEXT_PUBLIC_BROWSER_DEMO) return;
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Storage or cookies blocked: Prism works without it.
    });
  }, []);
  return null;
}
