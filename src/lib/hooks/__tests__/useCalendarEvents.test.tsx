/**
 * @jest-environment jsdom
 */
/**
 * A dashboard widget asks for the past month and the coming weeks in one
 * request. The API sorts oldest first and stops at the requested cap, so a cap
 * the past month could fill left the widget with "No upcoming events" while the
 * Calendar page listed them (#1395).
 *
 * The fake API below behaves as /api/events does: it keeps events in the
 * window, sorts by start and returns at most `limit` of them.
 */
import { renderHook, waitFor } from '@testing-library/react';
import { addDays, subDays } from 'date-fns';
import { useCalendarEvents } from '../useCalendarEvents';

const DAY = 24 * 60 * 60 * 1000;

/** A household's month: 550 events behind today, 315 ahead (the report's shape). */
function household(): { id: string; title: string; startTime: string; endTime: string; allDay: boolean }[] {
  const now = Date.now();
  const event = (i: number, at: number) => ({
    id: `e${i}`,
    title: `Event ${i}`,
    startTime: new Date(at).toISOString(),
    endTime: new Date(at + 60 * 60 * 1000).toISOString(),
    allDay: false,
  });
  const past = Array.from({ length: 550 }, (_, i) => event(i, subDays(now, 29).getTime() + (i * 28 * DAY) / 550));
  const ahead = Array.from({ length: 315 }, (_, i) => event(550 + i, addDays(now, 1).getTime() + (i * 25 * DAY) / 315));
  return [...past, ...ahead];
}

function fakeApi(all: ReturnType<typeof household>) {
  return jest.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), 'http://prism.test');
    if (url.pathname !== '/api/events') {
      return { ok: true, status: 200, json: async () => ({ calendars: [] }) };
    }
    const start = Date.parse(url.searchParams.get('startDate')!);
    const end = Date.parse(url.searchParams.get('endDate')!);
    const limit = Number(url.searchParams.get('limit') ?? 100);
    const events = all
      .filter((e) => Date.parse(e.startTime) >= start && Date.parse(e.startTime) <= end)
      .sort((a, b) => a.startTime.localeCompare(b.startTime))
      .slice(0, limit);
    return { ok: true, status: 200, json: async () => ({ events, total: events.length }) };
  });
}

afterEach(() => { jest.restoreAllMocks(); });

describe('useCalendarEvents', () => {
  it('returns upcoming events when the past month alone holds more than 500 (#1395)', async () => {
    global.fetch = fakeApi(household()) as unknown as typeof fetch;

    const { result } = renderHook(() => useCalendarEvents({ daysToShow: 30, autoSyncMinutes: 0, refreshInterval: 0 }));

    await waitFor(() => expect(result.current.loading).toBe(false));
    const upcoming = result.current.events.filter((e) => e.startTime.getTime() > Date.now());
    expect(upcoming).toHaveLength(315);
    expect(result.current.events).toHaveLength(865);
  });
});
