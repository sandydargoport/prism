'use client';

import { useEffect, useCallback, useMemo } from 'react';
import { parseStored, readStored, useHydrated, useStoredString, writeStored } from './useStoredValue';
import type { CalendarEvent } from '@/types/calendar';
import { sharedGet } from '@/lib/utils/sharedGet';
import { HIDDEN_HOURS_SETTING_KEY, type HiddenHoursSettings } from '@/lib/calendar/hiddenHours';

// localStorage key doubles as a fast-paint cache AND the migration source for
// installs that stored hidden-hours locally before it moved to the database.
const CACHE_KEY = 'prism:calendar-hidden-hours';
const SETTING_KEY = HIDDEN_HOURS_SETTING_KEY;

const DEFAULT_SETTINGS: HiddenHoursSettings = {
  mode: 'manual',
  startHour: 0,
  endHour: 6,
  bufferHours: 1,
  enabled: false,
};

function normalize(parsed: unknown): HiddenHoursSettings {
  const p = (parsed ?? {}) as Partial<HiddenHoursSettings>;
  return {
    mode: p.mode === 'manual' || p.mode === 'auto-fit' ? p.mode : DEFAULT_SETTINGS.mode,
    startHour: typeof p.startHour === 'number' ? p.startHour : DEFAULT_SETTINGS.startHour,
    endHour: typeof p.endHour === 'number' ? p.endHour : DEFAULT_SETTINGS.endHour,
    bufferHours: typeof p.bufferHours === 'number' ? p.bufferHours : DEFAULT_SETTINGS.bufferHours,
    enabled: typeof p.enabled === 'boolean' ? p.enabled : DEFAULT_SETTINGS.enabled,
  };
}

/** The cached settings as stored right now, or null when there are none. */
function readCached(): HiddenHoursSettings | null {
  const raw = readStored(CACHE_KEY);
  return raw === null ? null : normalize(parseStored(CACHE_KEY, raw));
}

const clampHour = (hour: number) => Math.min(23, Math.max(0, hour));

/**
 * The hours a day or week view shows, given the hidden-hours settings and, for
 * auto-fit, the events in view and `itemHours`, the hours of the meals, chores
 * and tasks drawn with them, so auto-fit never hides one. Also what dims an idle screen (see idleDim).
 */
export function visibleHours(
  settings: HiddenHoursSettings,
  events?: CalendarEvent[],
  range?: { from: Date; to: Date },
  itemHours: number[] = [],
): number[] {
  const allHours = Array.from({ length: 24 }, (_, i) => i);
  if (!settings.enabled) {
    return allHours;
  }

  if (settings.mode === 'manual') {
    return allHours.filter((hour) => {
      if (settings.startHour <= settings.endHour) {
        return hour < settings.startHour || hour >= settings.endHour;
      }
      return hour >= settings.endHour && hour < settings.startHour;
    });
  }

  if (settings.mode === 'auto-fit' && events && range) {
    const timedEvents = events.filter((event) =>
      !event.allDay && event.endTime > range.from && event.startTime < range.to
    );

    if (timedEvents.length === 0 && itemHours.length === 0) {
      return allHours.filter((hour) => hour >= 8 && hour <= 18);
    }

    let minHour = 23;
    let maxHour = 0;

    for (const event of timedEvents) {
      const eventStart = event.startTime < range.from ? range.from : event.startTime;
      const eventEnd = event.endTime > range.to ? range.to : event.endTime;
      const startHour = eventStart.getHours();

      let endHour = eventEnd.getHours();
      if (
        eventEnd.getMinutes() === 0 &&
        eventEnd.getSeconds() === 0 &&
        eventEnd.getMilliseconds() === 0
      ) {
        endHour = Math.max(startHour, endHour - 1);
      }

      minHour = Math.min(minHour, startHour);
      maxHour = Math.max(maxHour, endHour);
    }

    for (const hour of itemHours) {
      minHour = Math.min(minHour, hour);
      maxHour = Math.max(maxHour, hour);
    }

    minHour = clampHour(minHour - settings.bufferHours);
    maxHour = clampHour(maxHour + settings.bufferHours);

    if (maxHour - minHour < 4) {
      const center = (minHour + maxHour) / 2;
      minHour = clampHour(Math.floor(center - 2));
      maxHour = clampHour(Math.ceil(center + 2));
    }

    return allHours.filter((hour) => hour >= minHour && hour <= maxHour);
  }

  return allHours;
}

export function useHiddenHours() {
  // The localStorage cache is read through the stored-value store, so the
  // first render of a client-side mount already has it (the calendar does not
  // flash default hours), and every mounted copy of this hook follows a change
  // made through any other.
  const raw = useStoredString(CACHE_KEY);
  const settings = useMemo(
    () => (raw === null ? DEFAULT_SETTINGS : normalize(parseStored(CACHE_KEY, raw))),
    [raw],
  );
  // False on the server and while hydrating, when storage is not readable yet.
  const loaded = useHydrated();

  // The database value is authoritative: it replaces the cache when present.
  useEffect(() => {
    let active = true;
    sharedGet('/api/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active) return;
        const dbValue = data?.settings?.[SETTING_KEY];
        const cached = readCached();
        if (dbValue && typeof dbValue === 'object') {
          writeStored(CACHE_KEY, JSON.stringify(normalize(dbValue)));
        } else if (cached) {
          // One-time migration: DB has no value yet but this device had a local
          // one — push it up so it persists and reaches other devices.
          fetch('/api/settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key: SETTING_KEY, value: cached }),
          }).catch(() => {});
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const setSettings = useCallback((newSettings: Partial<HiddenHoursSettings>) => {
    // Built on the store rather than the last render, so two calls in one
    // batch build on each other.
    const updated = { ...(readCached() ?? DEFAULT_SETTINGS), ...newSettings };
    // Cache locally for instant paint next load.
    writeStored(CACHE_KEY, JSON.stringify(updated));
    // Persist to the DB (requires settings permission; a display-only session
    // silently keeps the local value if the PATCH is refused).
    fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: SETTING_KEY, value: updated }),
    }).catch(() => {});
  }, []);

  // Toggle hidden state
  const toggleHidden = useCallback(() => {
    setSettings({ enabled: !settings.enabled });
  }, [settings.enabled, setSettings]);

  // Set time range
  const setTimeRange = useCallback((startHour: number, endHour: number) => {
    setSettings({ startHour, endHour });
  }, [setSettings]);

  const getVisibleHours = useCallback(
    (events?: CalendarEvent[], range?: { from: Date; to: Date }, itemHours?: number[]): number[] =>
      visibleHours(settings, events, range, itemHours),
    [settings],
  );

  return {
    settings,
    loaded,
    setSettings,
    toggleHidden,
    setTimeRange,
    getVisibleHours,
  };
}
