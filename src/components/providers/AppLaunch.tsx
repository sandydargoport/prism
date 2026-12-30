'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** The browser's Launch Handler API, which TypeScript does not describe yet. */
type LaunchQueue = { setConsumer: (consumer: (launch: { targetURL?: string | null }) => void) => void };

/**
 * Opening the installed app while it is already open (#1714). The manifest has
 * the browser bring the open window forward without loading anything, so the
 * icon returns to Prism as it was left. The icon's shortcuts (Shopping List,
 * Tasks, Messages) name a page, and that page has to be opened here.
 */
export function AppLaunch() {
  const router = useRouter();

  useEffect(() => {
    const queue = (window as { launchQueue?: LaunchQueue }).launchQueue;
    queue?.setConsumer(({ targetURL }) => {
      if (!targetURL) return;
      const to = new URL(targetURL, window.location.origin);
      // The icon itself opens "/". The launch that started this page arrives
      // here too, already on its page or sent to sign in first.
      if (to.origin !== window.location.origin || to.pathname === '/') return;
      if (to.pathname === window.location.pathname || window.location.pathname === '/login') return;
      router.push(to.pathname + to.search);
    });
  }, [router]);

  return null;
}
