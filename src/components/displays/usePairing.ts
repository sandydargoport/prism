'use client';

import { useCallback, useRef, useState } from 'react';
import { useFetchOnMount } from '@/lib/hooks/useFetchOnMount';
import { useVisibilityPolling } from '@/lib/hooks/useVisibilityPolling';
import { openDeviceChecklist } from './DeviceChecklist';
import { resetSyncBase, syncScreenSettings } from '@/lib/displays/displaySettingsSync';

/** How often a screen showing a code asks whether it was claimed. */
const ASK_MS = 2000;

export type Pairing =
  /** No code yet, or none to be had (a demo, or the store is down). */
  | { status: 'none' }
  | { status: 'waiting'; code: string }
  | { status: 'expired' }
  | { status: 'claimed' };

/**
 * A code for this browser to show, and what happens when a phone claims it
 * (#1003): the browser becomes that screen and opens its dashboard. A code
 * nobody claims stops asking when it expires; `renew` gets another.
 */
export function usePairing(): { pairing: Pairing; renew: () => void } {
  const [pairing, setPairing] = useState<Pairing>({ status: 'none' });
  const asking = useRef(false);

  const renew = useCallback(async () => {
    const res = await fetch('/api/displays/pair', { method: 'POST' }).catch(() => null);
    const data = res?.ok ? await res.json().catch(() => null) : null;
    if (data?.code) setPairing({ status: 'waiting', code: data.code });
  }, []);
  useFetchOnMount(renew);

  const ask = async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      const res = await fetch('/api/displays/pair');
      const status = res.ok ? (await res.json()).status : 'waiting';
      if (status === 'expired') setPairing({ status: 'expired' });
      if (status === 'claimed') {
        setPairing({ status: 'claimed' });
        // It starts with what this browser has, as when named on itself.
        resetSyncBase();
        await syncScreenSettings().catch(() => null);
        // What is left is on the device itself; its dashboard opens with the list.
        openDeviceChecklist();
        // The home page sends a named screen to its own dashboard. A full load,
        // so the new cookies and settings are read afresh.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.assign('/');
      }
    } catch {
      // Offline for a moment; the next round will do.
    } finally {
      asking.current = false;
    }
  };
  // Also while idle: the phone may take longer than the screen's idle time.
  useVisibilityPolling(() => void ask(), pairing.status === 'waiting' ? ASK_MS : 0, { pollWhileIdle: true });

  return { pairing, renew: () => void renew() };
}
