'use client';

import { useTimeFormat } from '@/components/providers';
import { useNow } from '@/lib/hooks/useNow';
import { computeCountdown, readCountdownSettings } from '@/lib/countdown';
import type { CalendarEvent } from '@/types/calendar';

/** The count at this moment, ticking every half minute, in the household zone. */
export function useCountdown(settings: unknown, events?: CalendarEvent[], fixedNow?: Date, timeZone?: string) {
  const tick = useNow(30_000);
  const { householdTimezone } = useTimeFormat();
  return computeCountdown(readCountdownSettings(settings), fixedNow ?? tick, timeZone ?? householdTimezone, events);
}
