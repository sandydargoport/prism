'use client';

import { useEffect } from 'react';
import { useStoredString } from '@/lib/hooks/useStoredValue';
import { KEEP_SCREEN_ON_KEY } from '@/lib/displays/screenSettings';

/** How soon a lock the device took back, or refused, is asked for again. */
const RETRY_MS = 60_000;

/**
 * A screen's Keep the screen on setting (#1712): holds the browser's wake lock, so a
 * tablet used as a wall screen does not turn off while Prism is showing.
 *
 * The browser drops the lock whenever the page is hidden, and the device may
 * drop or refuse it (a low battery, say), so it is asked for again when the
 * page is back in view and once a minute while it is missing. Browsers offer it
 * only on https or localhost; elsewhere this does nothing.
 */
export function KeepScreenOn() {
  const on = useStoredString(KEEP_SCREEN_ON_KEY) === 'true';

  useEffect(() => {
    // The dashboard inside an editor's frame shows another screen's settings.
    if (!on || window.top !== window || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let asking = false;
    let stopped = false;

    const hold = async () => {
      if (stopped || asking || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      asking = true;
      try {
        const got = await navigator.wakeLock.request('screen');
        // Switched off while the browser was answering.
        if (stopped) await got.release();
        else lock = got;
      } catch {
        // Refused: the next minute, or the next time the page is shown, asks again.
      } finally {
        asking = false;
      }
    };

    void hold();
    document.addEventListener('visibilitychange', hold);
    const retry = window.setInterval(hold, RETRY_MS);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', hold);
      window.clearInterval(retry);
      void lock?.release().catch(() => {});
    };
  }, [on]);

  return null;
}
