/**
 * @jest-environment jsdom
 */
/**
 * Auto-fit trims the Day view to the hours in use. It used to look only at
 * events, so a chore outside them was dropped from the page without a word.
 */
import * as React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { DayViewSideBySide } from '../DayViewSideBySide';
import { NEW_INSTALL_HIDDEN_HOURS } from '@/lib/calendar/hiddenHours';
import type { DayBucket } from '@/lib/hooks/useWeekViewData';
import type { CalendarEvent } from '@/types/calendar';

jest.mock('@/components/providers', () => ({
  useTimeFormat: () => ({ timeFormat: '12h', displayTimezone: 'America/Chicago' }),
}));
jest.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));

beforeEach(() => {
  window.localStorage.clear();
  global.fetch = jest.fn(async () => ({
    ok: true,
    json: async () => ({ settings: { calendarHiddenHours: NEW_INSTALL_HIDDEN_HOURS } }),
  })) as unknown as typeof fetch;
});
afterEach(cleanup);

const dentist = {
  id: 'dentist', title: 'Emma dentist', allDay: false, color: '#5b7fea', calendarName: 'Family', calendarId: 'family',
  startTime: new Date('2026-11-03T15:00:00Z'), endTime: new Date('2026-11-03T16:00:00Z'),
} as CalendarEvent;

it('keeps a late chore on the page when the events end in the morning', async () => {
  const bucket = {
    meals: [], tasks: [],
    chores: [{ id: 'bins', title: 'Take out the bins', nextDueTime: '21:00' }],
  } as unknown as DayBucket;
  render(
    <DayViewSideBySide
      currentDate={new Date(2026, 10, 3)}
      events={[dentist]}
      calendarGroups={[]}
      onEventClick={() => {}}
      displayMode="cards"
      bucketsByDate={new Map([['2026-11-03', bucket]])}
    />,
  );
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  // The night is hidden, so auto-fit is on, and the chore is still there.
  expect(screen.queryByText(/^3\s?AM$/i)).toBeNull();
  expect(screen.getByText('Emma dentist')).toBeTruthy();
  expect(screen.getByText('Take out the bins')).toBeTruthy();
});
