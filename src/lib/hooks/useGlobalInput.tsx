'use client';

import { sharedGet } from '@/lib/utils/sharedGet';
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
} from 'react';
import { useIsMobile } from './useIsMobile';
import { useSpeechRecognition } from './useSpeechRecognition';
import { useResetOn } from './useResetOn';
import { toast } from '@/components/ui/use-toast';
import { isVirtualKeyboardTarget } from '@/lib/input/keyboardTarget';
import {
  keyboardHeightPx,
  restoreReveal,
  revealAboveKeyboard,
  type RevealRecord,
} from '@/lib/input/keyboardLayout';
import { effectiveKeyboardEnabled, useKeyboardDevicePref } from '@/lib/input/keyboardDevicePref';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface GlobalInputContextValue {
  keyboardVisible: boolean;
  isListening: boolean;
  isInputFocused: boolean;
  isMobile: boolean;
  activeInputRef: React.MutableRefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  activeContentEditableRef: React.MutableRefObject<HTMLElement | null>;
  setKeyboardVisible: (visible: boolean) => void;
  setIsListening: (v: boolean) => void;
  injectText: (text: string) => void;
  startListening: () => void;
  stopListening: () => void;
  /**
   * Whether Prism's keyboard is on for this device: the device's own choice,
   * else the household setting (#525). False until both are known.
   */
  virtualKeyboardEnabled: boolean;
  /**
   * The field's own `inputmode`, even while the provider has replaced it with
   * "none" to keep the OS keyboard down (#498). Read by auto-capitalization.
   */
  declaredInputMode: (el: HTMLElement) => string | null;
  /**
   * The field the keyboard is serving, as state, for anything that renders
   * from it. The refs above hold the same element for event handlers; a ref
   * alone does not re-render when focus moves between fields while the
   * keyboard stays open.
   */
  activeField: HTMLElement | null;
}

const GlobalInputContext = createContext<GlobalInputContextValue | null>(null);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function shouldShowKeyboard(el: Element): boolean {
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) return false;
  if (el instanceof HTMLInputElement) {
    return ['text', 'search', 'email', 'password'].includes(el.type.toLowerCase());
  }
  return true; // textarea
}

function isInsideKeyboard(el: Element): boolean {
  return isVirtualKeyboardTarget(el);
}

/** The element that takes focus for `el`: itself, or its contenteditable host. */
function editableHost(el: Element): HTMLElement | null {
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return el;
  if (!(el instanceof HTMLElement) || !el.isContentEditable) return null;
  let host: HTMLElement = el;
  while (host.parentElement?.isContentEditable) host = host.parentElement;
  return host;
}

function isRealKeyboardEvent(e: KeyboardEvent): boolean {
  if (!e.isTrusted) return false;
  if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Tab'].includes(e.key)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export function GlobalInputProvider({ children }: { children: React.ReactNode }) {
  const isMobile = useIsMobile();
  const [keyboardVisible, setKeyboardVisibleState] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);

  const activeInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const activeContentEditableRef = useRef<HTMLElement | null>(null);
  const [activeField, setActiveField] = useState<HTMLElement | null>(null);
  // Scroll and padding changes made to lift the field above the keyboard (#499).
  const revealRecordsRef = useRef<RevealRecord[]>([]);
  // The field currently carrying inputmode="none", and its attribute before.
  // While Prism's keyboard serves a field, the OS soft keyboard must stay down
  // or both appear stacked (#498). inputmode="none" is the standard way to tell
  // the browser a page supplies its own keyboard.
  const osKeyboardSuppressedRef = useRef<{ el: HTMLElement; prev: string | null } | null>(null);
  const suppressedForScan = useRef(false);
  const lastPointerTypeRef = useRef<'touch' | 'mouse' | 'keyboard'>('mouse');
  const textInjectedWhileOpen = useRef(false);
  // True while the most recent pointerdown landed on the virtual keyboard. The
  // durable guard against the recurring "first key tap dismisses the keyboard"
  // bug (#125/#135/#234): keyboard keys are non-focusable divs, so tapping one
  // blurs the input with a null relatedTarget and the focusout handler used to
  // tear the keyboard down. We instead detect the keyboard-origin blur here and
  // restore focus, independent of preventDefault (which simple-keyboard defeats)
  // and of relatedTarget (always null for div keys). See global-input-system.md.
  const pointerOnKeyboardRef = useRef(false);
  const keyboardVisibleRef = useRef(false);

  // The household setting, null until the fetch settles. A failed fetch
  // counts as the default (on), as it always has.
  const [householdEnabled, setHouseholdEnabled] = useState<boolean | null>(null);
  useEffect(() => {
    // The settings route answers every key at once, as { settings } (#1243).
    sharedGet('/api/settings')
      .then(r => r.ok ? r.json() : null)
      .then(data => setHouseholdEnabled(data?.settings?.['input.virtualKeyboardEnabled'] !== false))
      .catch(() => setHouseholdEnabled(true));
  }, []);
  // This device's choice overrides it (#525). Until both are known the
  // keyboard stays out of the way: opening it, or setting inputmode="none",
  // on a device set to Never would take its system keyboard away.
  const devicePref = useKeyboardDevicePref();
  const virtualKeyboardEnabled =
    effectiveKeyboardEnabled(devicePref.pref, devicePref.ready, householdEnabled) === true;
  const virtualKeyboardEnabledRef = useRef(virtualKeyboardEnabled);
  useEffect(() => { virtualKeyboardEnabledRef.current = virtualKeyboardEnabled; }, [virtualKeyboardEnabled]);

  // ---- injectText ----
  const injectText = useCallback((text: string) => {
    const input = activeInputRef.current;
    if (!input) return;
    const proto = input instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : window.HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (!setter) return;
    setter.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    textInjectedWhileOpen.current = true;
  }, []);

  // Mirror keyboardVisible into a ref so the document event handlers (bound once)
  // can read the live value without re-binding.
  useEffect(() => { keyboardVisibleRef.current = keyboardVisible; }, [keyboardVisible]);

  // ---- audio feedback ----
  const playBeep = useCallback(async () => {
    try {
      const res = await sharedGet('/api/settings');
      const household = res.ok ? (await res.json())?.settings : null;
      if (household?.['scanner.soundEnabled'] === false) return;
      const style: string = household?.['scanner.soundStyle'] ?? 'beep';

      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = style === 'scan' ? 1800 : 1200;
      gain.gain.setValueAtTime(0.25, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (style === 'scan' ? 0.08 : 0.15));
      osc.start(ctx.currentTime);
      osc.stop(ctx.currentTime + 0.2);
    } catch { /* ignore autoplay policy errors */ }
  }, []);

  // ---- barcode scan dispatch ----
  const dispatchScan = useCallback(async (barcode: string) => {
    suppressedForScan.current = true;
    setTimeout(() => { suppressedForScan.current = false; }, 500);
    playBeep();

    try {
      const res = await fetch('/api/shopping/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ barcode }),
      });
      if (res.status === 401) {
        toast({ title: 'Sign in to add by scan', description: 'This screen asks for a PIN before every change.' });
        return;
      }
      const data = await res.json() as {
        found: boolean;
        item?: { name: string };
        action?: string;
        itemId?: string;
        listId?: string;
      };

      if (!data.found) {
        toast({ title: `Unknown barcode`, description: `No product found for ${barcode}` });
        return;
      }

      // Notify shopping page if open
      window.dispatchEvent(new CustomEvent('prism:scan-result', { detail: data }));

      const isOnShopping = window.location.pathname.startsWith('/shopping');
      toast({
        title: data.action === 'updated_existing'
          ? `${data.item!.name} already on list`
          : `${data.item!.name} added`,
        description: isOnShopping ? undefined : 'View shopping list',
      });
    } catch {
      toast({ title: 'Scan failed', variant: 'destructive' });
    }
  }, [playBeep]);

  // ---- speech recognition ----
  const handleSpeechResult = useCallback((transcript: string) => {
    const editable = activeContentEditableRef.current;
    if (editable) {
      editable.focus();
      document.execCommand('insertText', false, transcript);
      textInjectedWhileOpen.current = true;
      return;
    }
    const input = activeInputRef.current;
    if (!input) return;
    const current = input.value;
    const sep = current.length > 0 && !current.endsWith(' ') ? ' ' : '';
    injectText(current + sep + transcript);
  }, [injectText]);

  const speech = useSpeechRecognition(handleSpeechResult);

  // ---- OS keyboard suppression (#498) ----
  const releaseOsKeyboard = useCallback(() => {
    const s = osKeyboardSuppressedRef.current;
    if (!s) return;
    osKeyboardSuppressedRef.current = null;
    if (s.prev === null) s.el.removeAttribute('inputmode');
    else s.el.setAttribute('inputmode', s.prev);
  }, []);

  const suppressOsKeyboard = useCallback((el: HTMLElement) => {
    if (osKeyboardSuppressedRef.current?.el === el) return;
    releaseOsKeyboard();
    osKeyboardSuppressedRef.current = { el, prev: el.getAttribute('inputmode') };
    el.setAttribute('inputmode', 'none');
  }, [releaseOsKeyboard]);

  const declaredInputMode = useCallback((el: HTMLElement) => {
    const s = osKeyboardSuppressedRef.current;
    return s?.el === el ? s.prev : el.getAttribute('inputmode');
  }, []);

  // ---- scroll helpers (#499) ----
  const releaseView = useCallback((restorePosition: boolean) => {
    restoreReveal(revealRecordsRef.current, restorePosition);
    revealRecordsRef.current = [];
  }, []);

  const scrollInputIntoView = useCallback((el: Element) => {
    // Moving to another field while the keyboard stays open: drop the old
    // padding but leave the view where it is.
    releaseView(false);
    const keyboardTop = window.innerHeight - keyboardHeightPx(window.innerHeight);
    // A form whose button sits below the field (the Babysitter Mode note box)
    // marks itself data-keyboard-reveal, so the whole of it comes up.
    const target = el.closest('[data-keyboard-reveal]') ?? el;
    revealRecordsRef.current = revealAboveKeyboard(target, keyboardTop);
  }, [releaseView]);

  // ---- setKeyboardVisible (public) ----
  const setKeyboardVisible = useCallback((visible: boolean) => {
    // The toggle button is hidden when the keyboard is off, but refuse here
    // too: opening it would also suppress the system keyboard.
    if (visible && !virtualKeyboardEnabledRef.current) return;
    setKeyboardVisibleState(visible);
    if (visible) {
      textInjectedWhileOpen.current = false;
      // Opened from the toggle button on a field focused without touch.
      const el = activeContentEditableRef.current ?? activeInputRef.current;
      if (el) suppressOsKeyboard(el);
    } else {
      // Explicit close (↓ dismiss / Enter). Clear the keyboard-tap flag so the
      // blur those keys trigger isn't caught by the focusout refocus guard,
      // which would otherwise immediately reopen the keyboard.
      pointerOnKeyboardRef.current = false;
      releaseView(!textInjectedWhileOpen.current);
      textInjectedWhileOpen.current = false;
    }
  }, [releaseView, suppressOsKeyboard]);

  // ---- keyboard height CSS var, and lifting the field above it ----
  // `data-virtual-keyboard-open` + `--keyboard-height` let CSS move dialogs
  // into the space above the keyboard (globals.css). Both are set before the
  // reveal so it measures the dialog in its lifted position.
  useEffect(() => {
    const root = document.documentElement;
    if (!keyboardVisible) {
      root.style.setProperty('--keyboard-height', '0px');
      root.removeAttribute('data-virtual-keyboard-open');
      return;
    }
    const applyHeight = () => {
      root.style.setProperty('--keyboard-height', `${keyboardHeightPx(window.innerHeight)}px`);
    };
    applyHeight();
    root.setAttribute('data-virtual-keyboard-open', '');
    const el = activeContentEditableRef.current ?? activeInputRef.current;
    if (el) scrollInputIntoView(el);
    window.addEventListener('resize', applyHeight);
    return () => window.removeEventListener('resize', applyHeight);
  }, [keyboardVisible, scrollInputIntoView]);

  // Turned off on this device while open (from Settings in another view):
  // close it in the same render, then give the field its own keyboard back.
  useResetOn(virtualKeyboardEnabled, () => {
    if (!virtualKeyboardEnabled) setKeyboardVisibleState(false);
  });
  useEffect(() => {
    if (!virtualKeyboardEnabled) releaseOsKeyboard();
  }, [virtualKeyboardEnabled, releaseOsKeyboard]);

  // Put the field's own inputmode back if the provider goes away.
  useEffect(() => releaseOsKeyboard, [releaseOsKeyboard]);

  // ---- barcode buffer ----
  const barcodeBuffer = useRef<{ char: string; time: number }[]>([]);

  // ---- document event listeners ----
  useEffect(() => {
    const prismKeyboardApplies = () =>
      // A device explicitly set to "Always" bypasses the touch check: some
      // Chromium/Wayland builds (Raspberry Pi OS) report touchscreen input
      // as pointerType "mouse", so requiring 'touch' would leave the
      // keyboard permanently closed on those devices (#627).
      (lastPointerTypeRef.current === 'touch' || devicePref.pref === 'always') &&
      !isMobile &&
      !suppressedForScan.current &&
      virtualKeyboardEnabled;

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        lastPointerTypeRef.current = 'touch';
      } else if (e.pointerType === 'mouse') {
        lastPointerTypeRef.current = 'mouse';
      }
      const t = e.target;
      pointerOnKeyboardRef.current = t instanceof Element && isInsideKeyboard(t);

      // A touch on a field Prism's keyboard will serve. Set inputmode="none"
      // now, BEFORE the field takes focus, so the OS keyboard never starts to
      // open (#498). A device set to "Always" also takes this path on a
      // pointerdown reported as "mouse": some Chromium/Wayland builds
      // (Raspberry Pi OS) never report touch input as "touch" (#627), and
      // this is also the only path that reopens the keyboard after Enter
      // closes it on a field that keeps focus (no focusin fires there).
      if ((e.pointerType !== 'touch' && devicePref.pref !== 'always') ||
        !(t instanceof Element) || !shouldShowKeyboard(t)) return;
      if (!prismKeyboardApplies()) return;
      const host = editableHost(t);
      if (!host) return;
      suppressOsKeyboard(host);
      // Re-tapping the field that already has focus (the keyboard was closed
      // by Enter, or by a physical key) fires no focusin. With the OS keyboard
      // suppressed, reopen Prism's here, or the tap would bring up nothing.
      const active = activeContentEditableRef.current ?? activeInputRef.current;
      if (host === active && document.activeElement === host && !keyboardVisibleRef.current) {
        textInjectedWhileOpen.current = false;
        setKeyboardVisibleState(true);
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as Element;
      const previous = activeContentEditableRef.current ?? activeInputRef.current;
      if (!shouldShowKeyboard(target)) {
        releaseOsKeyboard();
        activeInputRef.current = null;
        activeContentEditableRef.current = null;
        setActiveField(null);
        setIsInputFocused(false);
        setKeyboardVisibleState(false);
        return;
      }
      if (target instanceof HTMLElement && target.isContentEditable) {
        activeContentEditableRef.current = target;
        activeInputRef.current = null;
      } else {
        activeInputRef.current = target as HTMLInputElement | HTMLTextAreaElement;
        activeContentEditableRef.current = null;
      }
      setActiveField(target as HTMLElement);
      setIsInputFocused(true);
      if (prismKeyboardApplies()) {
        const host = editableHost(target);
        if (host) suppressOsKeyboard(host);
        const wasVisible = keyboardVisibleRef.current;
        setKeyboardVisibleState(true);
        // Opening: the keyboardVisible effect lifts the field. Already open:
        // lift it here, unless this focusin is the restore-focus that follows
        // a key tap, where the field is already in place.
        if (wasVisible && target !== previous) scrollInputIntoView(target);
      } else {
        // Mouse, phone width, keyboard disabled: leave the OS keyboard alone.
        releaseOsKeyboard();
      }
    };

    const onFocusOut = (e: FocusEvent) => {
      const next = e.relatedTarget as Element | null;
      const from = e.target as Element | null;
      // Only react when the element LOSING focus is the input we're tracking.
      // Otherwise this global handler fires on every unrelated focus move — e.g.
      // Radix Select cycling focus across its options — and repeatedly hides the
      // keyboard / restores scroll, which nudges the list under the finger and
      // makes option taps land a row off ("sometimes clicks past it").
      if (from !== activeInputRef.current && from !== activeContentEditableRef.current) return;
      // Focus moved to a focusable keyboard control — keep the keyboard open.
      if (next && isInsideKeyboard(next)) return;
      // Tapping a (non-focusable) key blurs the input with a null relatedTarget.
      // Restore focus and keep the keyboard open instead of tearing it down.
      if (pointerOnKeyboardRef.current) {
        const el = activeContentEditableRef.current ?? activeInputRef.current;
        if (el) { el.focus({ preventScroll: true }); return; }
      }
      releaseOsKeyboard();
      activeInputRef.current = null;
      activeContentEditableRef.current = null;
      setActiveField(null);
      setIsInputFocused(false);
      setKeyboardVisibleState(false);
      releaseView(!textInjectedWhileOpen.current);
      textInjectedWhileOpen.current = false;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      // Physical keyboard auto-dismiss
      if (isRealKeyboardEvent(e)) {
        setKeyboardVisibleState(false);
      }

      // Barcode scanner detection
      if (e.key === 'Enter') {
        const buf = barcodeBuffer.current;
        if (buf.length >= 10) {
          const elapsed = buf[buf.length - 1]!.time - buf[0]!.time;
          if (elapsed < 100) {
            const barcode = buf.map(b => b.char).join('');
            barcodeBuffer.current = [];
            e.preventDefault();
            dispatchScan(barcode);
            return;
          }
        }
        barcodeBuffer.current = [];
        return;
      }
      if (e.key.length === 1) {
        const now = Date.now();
        barcodeBuffer.current.push({ char: e.key, time: now });
        const cutoff = now - 200;
        barcodeBuffer.current = barcodeBuffer.current.filter(b => b.time >= cutoff);
      } else {
        barcodeBuffer.current = [];
      }
    };

    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('focusin', onFocusIn, { passive: true });
    document.addEventListener('focusout', onFocusOut, { passive: true });
    document.addEventListener('keydown', onKeyDown);

    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('keydown', onKeyDown);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMobile, virtualKeyboardEnabled, devicePref.pref, scrollInputIntoView, releaseView, suppressOsKeyboard, releaseOsKeyboard]);

  const value = useMemo<GlobalInputContextValue>(() => ({
    keyboardVisible,
    isListening: speech.isListening,
    isInputFocused,
    isMobile,
    activeInputRef,
    activeContentEditableRef,
    setKeyboardVisible,
    setIsListening: () => {},
    injectText,
    startListening: speech.start,
    stopListening: speech.stop,
    virtualKeyboardEnabled,
    declaredInputMode,
    activeField,
  }), [
    keyboardVisible, speech.isListening, speech.start, speech.stop,
    isInputFocused, isMobile, setKeyboardVisible, injectText, virtualKeyboardEnabled,
    declaredInputMode, activeField,
  ]);

  return (
    <GlobalInputContext.Provider value={value}>
      {children}
    </GlobalInputContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useGlobalInput(): GlobalInputContextValue {
  const ctx = useContext(GlobalInputContext);
  if (!ctx) throw new Error('useGlobalInput must be used inside GlobalInputProvider');
  return ctx;
}
