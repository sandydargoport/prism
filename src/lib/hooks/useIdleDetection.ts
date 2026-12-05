'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useIsPWA } from './useIsPWA';
import { isStayingAwake, subscribeStayAwake } from './stayAwake';
import { resolveAwayAutoAfter } from '@/lib/awayMode/autoAfter';
import { isNamedScreen } from '@/lib/displays/namedScreen';

const STORAGE_KEY = 'prism-screensaver-timeout';
const LAST_ACTIVITY_KEY = 'prism-last-activity';
const DEFAULT_TIMEOUT = 120;

function getStoredTimeout(): number {
  if (typeof window === 'undefined') return DEFAULT_TIMEOUT;
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored !== null ? Number(stored) : DEFAULT_TIMEOUT;
}

function updateLastActivity() {
  if (typeof window !== 'undefined') {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
  }
}

function getLastActivity(): number {
  if (typeof window === 'undefined') return Date.now();
  const stored = localStorage.getItem(LAST_ACTIVITY_KEY);
  return stored !== null ? Number(stored) : Date.now();
}

/** How long after a waking touch its follow-on events are still that tap's. */
export const WAKE_TAP_MS = 600;

const TAP_TAIL = ['pointerup', 'mousedown', 'mouseup', 'click'] as const;

/**
 * Stop the rest of a tap that only wakes something (its pointerup, compatibility mouse events
 * and click) from reaching the dashboard under the screensaver. The click ends
 * the tap; a timer ends it if no click comes, so a later tap is never eaten.
 */
export function swallowRestOfTap() {
  if (typeof window === 'undefined') return;
  const swallow = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'click') stop();
  };
  const stop = () => {
    clearTimeout(timer);
    TAP_TAIL.forEach((t) => window.removeEventListener(t, swallow, true));
  };
  TAP_TAIL.forEach((t) => window.addEventListener(t, swallow, true));
  const timer = setTimeout(stop, WAKE_TAP_MS);
}

export function useIdleDetection(initialTimeout?: number) {
  const isPWA = useIsPWA();
  const [timeout, setTimeoutValue] = useState(() => initialTimeout ?? getStoredTimeout());
  const [isIdle, setIsIdle] = useState(false);
  const forcedRef = useRef(false);
  const isIdleRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const awayModeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // The dismiss listener reads this, so it knows whether a touch woke the screen.
  useEffect(() => {
    isIdleRef.current = isIdle;
  }, [isIdle]);

  // Listen for timeout changes from settings
  useEffect(() => {
    const handler = (e: CustomEvent<number>) => {
      setTimeoutValue(e.detail);
    };
    window.addEventListener('prism:screensaver-timeout-change', handler as EventListener);
    return () => window.removeEventListener('prism:screensaver-timeout-change', handler as EventListener);
  }, []);

  // Start the countdown to idle again. Not while a switch keeps the screen
  // awake (#1347): then nothing counts down until it ends.
  const restartCountdown = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (timeout > 0 && !isStayingAwake()) {
      timerRef.current = setTimeout(() => setIsIdle(true), timeout * 1000);
    }
  }, [timeout]);

  // Reset idle timer on user activity (restarts countdown)
  const resetTimer = useCallback(() => {
    // Update last activity for away mode tracking
    updateLastActivity();
    restartCountdown();
  }, [restartCountdown]);

  // Dismiss idle state on deliberate interaction (click, keydown, touch)
  const dismissIdle = useCallback(() => {
    if (!forcedRef.current) {
      setIsIdle(false);
    }
    // After forceIdle, first deliberate interaction clears the flag,
    // second one actually dismisses. This prevents the mouseup from
    // the screensaver button from immediately dismissing.
    if (forcedRef.current) {
      forcedRef.current = false;
      return;
    }
    setIsIdle(false);
    resetTimer();
  }, [resetTimer]);

  const forceIdle = useCallback(() => {
    forcedRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    setIsIdle(true);
  }, []);

  // Dismissal is registered ALWAYS — including in a PWA, and including when
  // the timeout is "Never".
  //
  // The screensaver can be opened deliberately from the toolbar button, which
  // dispatches 'prism:screensaver' and is not gated on either condition. When
  // this effect skipped registration, that button had no counterpart: nothing
  // anywhere could clear isIdle, so an installed app was stuck on the
  // screensaver until it was force-closed. The auto-idle TIMER below is still
  // skipped on a PWA, which is the documented intent (a phone has no idle
  // state, and auto-locking someone out of their own device is wrong) — but
  // that intent never implied "cannot be dismissed".
  useEffect(() => {
    const maybeDismiss = (e: Event) => {
      // Record activity before the keep-region check, not after it.
      //
      // Activity is otherwise only written by resetTimer(), which dismissIdle()
      // calls — so every interaction that reaches dismissIdle already counted.
      // Taps inside a data-screensaver-keep region return below WITHOUT
      // reaching it, which made the calendar's on-screensaver view controls the
      // one way to use the display without the display noticing. That guard
      // exists so the overlay is not dismissed; it was never meant to mean
      // nobody is standing here.
      updateLastActivity();
      const target = e.target as Element | null;
      if (target && typeof target.closest === 'function' && target.closest('[data-screensaver-keep]')) {
        return;
      }
      // A touch that wakes the screen ends on whatever is under the finger,
      // because the overlay is gone before the touch is over. Without this
      // the same tap that woke the wall also checked off a task (#1112).
      if (e.type === 'touchstart' && isIdleRef.current && !forcedRef.current) {
        swallowRestOfTap();
      }
      dismissIdle();
    };
    const dismissEvents = ['mousedown', 'keydown', 'touchstart'] as const;
    // Passive: none of these call preventDefault, and a non-passive touchstart
    // on window makes the browser wait on JS before it can scroll. Every other
    // activity hook in the codebase already does this.
    dismissEvents.forEach((e) => window.addEventListener(e, maybeDismiss, { passive: true }));
    return () => {
      dismissEvents.forEach((e) => window.removeEventListener(e, maybeDismiss));
    };
  }, [dismissIdle]);

  // A phone has no idle state, so an installed app does not go idle by itself.
  // A screen named in Settings > Screens does, installed or not: installing the
  // app is how a wall tablet runs full-screen, and its screensaver and Away
  // Mode must still start (#1156).
  useEffect(() => {
    if (timeout <= 0 || (isPWA && !isNamedScreen())) return;

    // Mousemove/scroll only reset the idle timer, they don't dismiss the screensaver
    const moveEvents = ['mousemove', 'scroll'] as const;
    moveEvents.forEach((e) => window.addEventListener(e, resetTimer, { passive: true }));

    resetTimer();

    return () => {
      moveEvents.forEach((e) => window.removeEventListener(e, resetTimer));
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [resetTimer, timeout, isPWA]);

  // A switch that stays awake (#1347). When one starts, the screen wakes as
  // a touch would, but it is not someone at the screen, so Away Mode's clock
  // is left alone. While it is in force the screen does not go idle; when it
  // ends, the usual countdown starts from then.
  // The store tells only of a change.
  useEffect(() => subscribeStayAwake(() => {
    if (isStayingAwake()) {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
      forcedRef.current = false;
      setIsIdle(false);
    } else if (!(isPWA && !isNamedScreen())) {
      restartCountdown();
    }
  }), [isPWA, restartCountdown]);

  // Listen for custom screensaver activation event
  useEffect(() => {
    const handler = () => forceIdle();
    window.addEventListener('prism:screensaver', handler);
    return () => window.removeEventListener('prism:screensaver', handler);
  }, [forceIdle]);

  // Away mode auto-activation based on extended inactivity. How long is the
  // household's (#1159), read with the state on every check, so a change in
  // Settings reaches every screen within a minute.
  useEffect(() => {
    if (isPWA && !isNamedScreen()) {
      // Clear timer if disabled
      if (awayModeTimerRef.current) {
        clearInterval(awayModeTimerRef.current);
        awayModeTimerRef.current = null;
      }
      return;
    }

    const checkAwayMode = async () => {
      try {
        // Ask the server first. Activity is per-browser, but Away Mode is one
        // switch for the whole house, so the decision cannot be made from local
        // state alone: someone turning it off at the wall display has to count
        // against every other client's idle clock, or the most neglected tab in
        // the house wins and turns it straight back on.
        const stateRes = await fetch('/api/away-mode');
        if (!stateRes.ok) return;
        const state = await stateRes.json();
        if (state.enabled) return;
        const awayModeTimeout = await resolveAwayAutoAfter(state);
        if (awayModeTimeout <= 0) return;

        const disabledAt = state.disabledAt ? Date.parse(state.disabledAt) : 0;
        const lastActivity = Math.max(getLastActivity(), Number.isNaN(disabledAt) ? 0 : disabledAt);
        const hoursSinceActivity = (Date.now() - lastActivity) / (1000 * 60 * 60);

        if (hoursSinceActivity >= awayModeTimeout) {
          await fetch('/api/away-mode', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ enabled: true, autoActivated: true }),
          });
          window.dispatchEvent(new Event('prism:away-mode-change'));
        }
      } catch {
        // Ignore errors - away mode is optional
      }
    };

    // Check every minute
    awayModeTimerRef.current = setInterval(checkAwayMode, 60 * 1000);
    // Also check immediately
    checkAwayMode();

    return () => {
      if (awayModeTimerRef.current) {
        clearInterval(awayModeTimerRef.current);
        awayModeTimerRef.current = null;
      }
    };
  }, [isPWA]);

  return { isIdle, forceIdle };
}
