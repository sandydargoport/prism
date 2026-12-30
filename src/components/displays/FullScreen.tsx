'use client';

import { useEffect } from 'react';
import { useStoredString } from '@/lib/hooks/useStoredValue';
import { FULL_SCREEN_KEY } from '@/lib/displays/screenSettings';

/**
 * A screen's Full screen setting (#1709): hides the status bar and navigation
 * bar of a tablet used as a wall screen.
 *
 * A browser goes full screen only in answer to a touch, and leaves it on every
 * page load, so the next tap anywhere brings it back. The tap still does what
 * it was for.
 */
export function FullScreen() {
  const on = useStoredString(FULL_SCREEN_KEY) === 'true';

  useEffect(() => {
    // The dashboard inside an editor's frame shows another screen's settings.
    if (!on || window.top !== window || !document.fullscreenEnabled) return;
    const enter = () => {
      // Also true for a browser started in kiosk mode, which has no bars to hide.
      if (document.fullscreenElement || window.matchMedia('(display-mode: fullscreen)').matches) return;
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {
        // Refused, by a browser policy say: the next tap asks again.
      });
    };
    window.addEventListener('click', enter, true);
    return () => {
      window.removeEventListener('click', enter, true);
      if (document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {});
    };
  }, [on]);

  return null;
}
