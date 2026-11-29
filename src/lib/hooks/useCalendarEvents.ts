/**
 *
 * Provides a React hook for fetching and managing calendar events.
 *
 */

'use client';

import { mergeSharedEvents } from '@/lib/calendar/sharedEvents';
import { useNow } from '@/lib/hooks/useNow';
import { hiddenByTime } from '@/lib/calendar/displayRules';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { addDays, subDays, startOfDay, endOfDay } from 'date-fns';
import type { CalendarEvent } from '@/types/calendar';
import { useVisibilityPolling } from '@/lib/hooks/useVisibilityPolling';
import { usePollingInterval } from '@/lib/hooks/usePollingInterval';
import { useCachedMountFetch } from '@/lib/hooks/useCachedMountFetch';
import { navCacheGet, navCacheSet } from '@/lib/utils/navCache';
import { useLocalDateKey } from '@/lib/hooks/useLocalDateKey';
import { useFetchOnMount } from './useFetchOnMount';
import { sharedGet } from '@/lib/utils/sharedGet';
import { MAX_CALENDAR_EVENTS } from '@/lib/utils/calendarRange';

interface UseCalendarEventsOptions {
  /** Number of days to fetch events for (used only when rangeStart/rangeEnd are omitted). */
  daysToShow?: number;
  /**
   * Explicit fetch window. When both are provided they override the
   * today-anchored daysToShow window — used by the full calendar page so events
   * far from today (past a rolling horizon) don't disappear from the views.
   */
  rangeStart?: Date;
  rangeEnd?: Date;
  /**
   * Max events to request. Defaults to MAX_CALENDAR_EVENTS, the cap sized so a
   * window never truncates. The API returns the oldest events first, so a
   * lower cap spent on the past month left no upcoming events (#1395).
   */
  limit?: number;
  /** Auto-refresh interval in milliseconds (0 = disabled) */
  refreshInterval?: number;
  /** Start with demo data before API loads */
  useDemoFallback?: boolean;
  /** Auto-sync interval in minutes (0 = disabled, default = 10) */
  autoSyncMinutes?: number;
  /** When false, skip initial fetch and polling. Fetch triggers when enabled transitions to true. */
  enabled?: boolean;
}

interface UseCalendarEventsResult {
  events: CalendarEvent[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  syncCalendars: () => Promise<void>;
}

/**
 * Hook for fetching calendar events from the API
 */
export function useCalendarEvents(
  options: UseCalendarEventsOptions = {}
): UseCalendarEventsResult {
  const { daysToShow = 7, rangeStart, rangeEnd, limit = MAX_CALENDAR_EVENTS, refreshInterval = 5 * 60 * 1000, useDemoFallback = true, autoSyncMinutes = 10, enabled = true } = options;

  // The request URL doubles as the cache key. When an explicit range is given
  // it wins; otherwise fall back to the today-anchored daysToShow window.
  // Stable across remounts within the same day (deps are primitives).
  const dateKey = useLocalDateKey();
  const rangeStartMs = rangeStart?.getTime();
  const rangeEndMs = rangeEnd?.getTime();
  const cacheKey = useMemo(() => {
    let startDate: Date;
    let endDate: Date;
    if (rangeStartMs !== undefined && rangeEndMs !== undefined) {
      startDate = new Date(rangeStartMs);
      endDate = new Date(rangeEndMs);
    } else {
      const today = startOfDay(new Date());
      startDate = startOfDay(subDays(today, 30));
      endDate = endOfDay(addDays(today, daysToShow));
    }
    return `/api/events?startDate=${startDate.toISOString()}&endDate=${endDate.toISOString()}&limit=${limit}`;
    // dateKey is in the dependency list on purpose. Without it this memo's
    // deps are all constants, so the window computed from `new Date()` above
    // is frozen at mount — invisible on a page someone opens and closes, and
    // wrong for weeks on a display that is never reloaded. It changes exactly
    // once per local midnight, so it cannot trigger a refetch for any other
    // reason. Irrelevant when an explicit range was passed, but harmless.
  }, [daysToShow, rangeStartMs, rangeEndMs, limit, dateKey]);

  // One refresh interval's worth of age is what this hook already tolerates,
  // so a cached value that young is current by its own standard.
  const maxAgeMs = usePollingInterval(refreshInterval);
  const cached = navCacheGet<CalendarEvent[]>(cacheKey, maxAgeMs);
  const [events, setEvents] = useState<CalendarEvent[]>(() => cached ?? []);
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState<string | null>(null);
  const [lastSyncCheck, setLastSyncCheck] = useState<Date | null>(null);

  /**
   * Fetch events from the API
   */
  const fetchEvents = useCallback(async () => {
    if (!navCacheGet(cacheKey, maxAgeMs)) setLoading(true);
    try {
      setError(null);

      // cacheKey IS the request URL (same window + limit), so the fetch can
      // never diverge from what's cached.
      const response = await fetch(cacheKey);

      if (!response.ok) {
        if (response.status === 401) {
          window.dispatchEvent(new Event('prism:auth-expired'));
        }
        throw new Error('Failed to fetch events');
      }

      const data = await response.json();

      // Transform API response to CalendarEvent format
      const transformedEvents: CalendarEvent[] = data.events.map(
        (event: {
          id: string;
          title: string;
          description?: string;
          location?: string;
          startTime: string;
          endTime: string;
          allDay: boolean;
          color?: string;
          recurring?: boolean;
          recurrenceRule?: string | null;
          reminderMinutes?: number | null;
          inSeries?: boolean;
          calendarSource?: {
            id: string;
            name: string;
            color?: string;
            hideAfter?: string;
          };
        }) => ({
          id: event.id,
          title: event.title,
          description: event.description,
          location: event.location,
          startTime: new Date(event.startTime),
          endTime: new Date(event.endTime),
          allDay: event.allDay,
          color: event.color || event.calendarSource?.color || '#3B82F6',
          recurring: event.recurring,
          recurrenceRule: event.recurrenceRule,
          reminderMinutes: event.reminderMinutes,
          inSeries: event.inSeries,
          calendarName: event.calendarSource?.name || 'Local Calendar',
          calendarId: event.calendarSource?.id || 'local',
          ...(event.calendarSource?.hideAfter ? { hideAfter: event.calendarSource.hideAfter } : {}),
        })
      );

      // One event on two people's calendars is one event, in both colours (#1066).
      const merged = mergeSharedEvents(transformedEvents);
      navCacheSet(cacheKey, merged);
      setEvents(merged);
    } catch (err) {
      console.error('Error fetching events:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch events');
    } finally {
      setLoading(false);
    }
  }, [cacheKey, maxAgeMs]);

  /**
   * Trigger calendar sync
   */
  const syncCalendars = useCallback(async () => {
    // Skip sync in guest/display mode — no session cookie means no write access
    if (!document.cookie.includes('prism_session')) return;

    try {
      const response = await fetch('/api/calendars/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      // Silently ignore auth errors (401/403) - sync requires login
      if (response.status === 401 || response.status === 403) {
        return;
      }

      if (!response.ok) {
        throw new Error('Failed to sync calendars');
      }

      // Refresh events after sync
      await fetchEvents();
    } catch (err) {
      console.error('Error syncing calendars:', err);
      setError(err instanceof Error ? err.message : 'Failed to sync calendars');
    }
  }, [fetchEvents]);

  const adoptEvents = useCallback((cachedEvents: CalendarEvent[]) => {
    setEvents(cachedEvents);
    setLoading(false);
  }, []);

  // Initial fetch (skipped when disabled, or when the window this hook asks
  // for was already fetched within one refresh interval)
  useCachedMountFetch<CalendarEvent[]>({
    key: cacheKey,
    enabled,
    maxAgeMs,
    fetch: fetchEvents,
    adopt: adoptEvents,
  });

  // Refetch whenever a calendar sync or add completes anywhere in the app
  // (Settings "Sync Now", adding an iCal subscription, the Calendar page's
  // manage modal, …). A global window event keeps every calendar view — the
  // dashboard widget included — in sync without a manual page refresh, no
  // matter which page fired it. Mirrors the existing prism:auth-* events.
  useEffect(() => {
    if (!enabled) return;
    const handler = () => { fetchEvents(); };
    window.addEventListener('prism:calendar-synced', handler);
    return () => window.removeEventListener('prism:calendar-synced', handler);
  }, [enabled, fetchEvents]);

  // Periodic data refresh — pauses when tab is hidden
  useVisibilityPolling(fetchEvents, enabled ? refreshInterval : 0);

  // Auto-sync: check if any Google calendar is stale and trigger sync if needed
  const checkAndSync = useCallback(async () => {
    if (!enabled || autoSyncMinutes <= 0) return;
    try {
      const response = await sharedGet('/api/calendars');
      if (!response.ok) return;

      const data = await response.json();
      const calendars = data.calendars || [];

      const syncThreshold = new Date(Date.now() - autoSyncMinutes * 60 * 1000);
      const needsSync = calendars.some(
        (cal: { provider: string; enabled: boolean; lastSynced: string | null }) =>
          cal.provider === 'google' &&
          cal.enabled &&
          (!cal.lastSynced || new Date(cal.lastSynced) < syncThreshold)
      );

      if (needsSync) await syncCalendars();
      setLastSyncCheck(new Date());
    } catch (err) {
      console.error('[AutoSync] Error checking sync status:', err);
    }
  }, [enabled, autoSyncMinutes, syncCalendars]);

  // Initial sync check on mount / when enabled changes. checkAndSync returns
  // early when auto-sync is off.
  useFetchOnMount(checkAndSync);

  // Periodic sync check — pauses when tab is hidden
  useVisibilityPolling(checkAndSync, enabled && autoSyncMinutes > 0 ? autoSyncMinutes * 60 * 1000 : 0);

  // A calendar set to hide after a time of day (#877): its events on today's
  // date leave the screen once that time passes, by this screen's clock, and
  // are back the next day. Checked each minute.
  const now = useNow();
  const visibleEvents = useMemo(() => {
    if (!events.some((e) => e.hideAfter)) return events;
    const todayKey = localDayKey(now);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    return events.filter((e) => !hiddenByTime({
      hideAfter: e.hideAfter,
      eventDayKeys: eventLocalDayKeys(e),
      todayKey,
      nowMinutes,
    }));
  }, [events, now]);

  return {
    events: visibleEvents,
    loading,
    error,
    refresh: fetchEvents,
    syncCalendars,
  };
}

/** YYYY-MM-DD of a date on this screen's clock. */
function localDayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The days an event falls on, on this screen's clock. An all-day event is
 * stored as UTC midnight of its dates with an exclusive end.
 */
function eventLocalDayKeys(e: CalendarEvent): string[] {
  if (e.allDay) {
    const keys: string[] = [];
    for (let t = e.startTime.getTime(); t < e.endTime.getTime() && keys.length < 31; t += 86_400_000) {
      keys.push(new Date(t).toISOString().slice(0, 10));
    }
    return keys.length ? keys : [e.startTime.toISOString().slice(0, 10)];
  }
  return [localDayKey(e.startTime)];
}

/**
 * Hook for fetching calendar sources
 */
export function useCalendarSources() {
  const [calendars, setCalendars] = useState<
    Array<{
      id: string;
      provider: string;
      dashboardCalendarName: string;
      displayName: string | null;
      color: string | null;
      enabled: boolean;
      showInEventModal: boolean;
      isFamily: boolean;
      groupId: string | null;
      groupName: string | null;
      groupColor: string | null;
      lastSynced: string | null;
      syncErrors: { needsReauth?: boolean; removedAtSource?: boolean; lastError?: string; timestamp?: string } | null;
      providerConfig: Record<string, unknown> | null;
      user: { id: string; name: string; color: string } | null;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCalendars = useCallback(async () => {
    try {
      setError(null);
      const response = await sharedGet('/api/calendars');

      if (!response.ok) {
        throw new Error('Failed to fetch calendars');
      }

      const data = await response.json();
      setCalendars(data.calendars);
    } catch (err) {
      console.error('Error fetching calendars:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch calendars');
    } finally {
      setLoading(false);
    }
  }, []);

  useFetchOnMount(fetchCalendars);

  return {
    calendars,
    loading,
    error,
    refresh: fetchCalendars,
  };
}
