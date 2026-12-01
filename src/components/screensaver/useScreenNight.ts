'use client';

import { useEffect, useState } from 'react';
import { useResetOn } from '@/lib/hooks/useResetOn';
import { backgroundOf } from '@/lib/screenDay';
import { isNightAt, nightRule } from '@/lib/throughTheDay';
import { useSkyLocation } from './useIdleBackground';
import { useScreenDay } from './useScreenDay';

/**
 * Whether it is night now by this screen's own rule (When idle > Advanced >
 * Night is), whether or not anyone is using the screen (#1415). The same
 * night `screenStateAt` gives the idle scene: the screen's day, its rule, and
 * the household location for dusk and dawn. Checked again each minute while
 * `enabled`; when not enabled it asks for nothing and says false.
 */
export function useScreenNight(enabled: boolean): boolean {
  const { day } = useScreenDay();
  const rule = nightRule(backgroundOf(day));
  const { lat, lon } = useSkyLocation(enabled && rule.by === 'sun');
  const [now, setNow] = useState(() => new Date());
  // Taken again when it is turned on, so a choice made hours after the page
  // loaded is not judged by the time the page loaded.
  useResetOn(enabled, () => setNow(new Date()));
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  return enabled && isNightAt(rule, now, lat, lon);
}
