/**
 * @jest-environment jsdom
 */
/**
 * Copy an event (#1491): the form opens as a new event prefilled from the
 * source, and saving POSTs a separate event rather than editing the source.
 */
import React from 'react';
import { render, fireEvent, waitFor, screen } from '@testing-library/react';

jest.mock('@/lib/hooks', () => ({
  useCalendarSources: () => ({
    calendars: [
      { id: 'cal-1', provider: 'local', enabled: true, displayName: 'Family', dashboardCalendarName: 'Family', isFamily: true, color: '#336699' },
      { id: 'cal-2', provider: 'local', enabled: true, displayName: 'Sports', dashboardCalendarName: 'Sports', color: '#993366' },
      { id: 'cal-sub', provider: 'ical', enabled: true, displayName: 'League feed', dashboardCalendarName: 'League feed', color: '#669933' },
    ],
  }),
}));
jest.mock('@/components/providers', () => ({
  useAuth: () => ({ activeUser: null }),
  useTimeFormat: () => ({ timeFormat: '24h', displayTimezone: 'America/Chicago' }),
}));
jest.mock('@/components/ui/use-toast', () => ({ toast: jest.fn() }));

import { AddEventModal } from '../AddEventModal';

const fetchMock = jest.fn((_url: string, _init?: RequestInit) =>
  Promise.resolve({ ok: true, json: async () => ({}) } as Response));
beforeEach(() => {
  fetchMock.mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
});

const source = {
  id: 'series-7_20261118',
  title: 'Swim practice',
  description: 'Bring goggles',
  location: 'Community Pool',
  // 17:00-18:00 Chicago.
  startTime: '2026-11-18T23:00:00.000Z',
  endTime: '2026-11-19T00:00:00.000Z',
  allDay: false,
  recurring: true,
  recurrenceRule: 'FREQ=WEEKLY;BYDAY=WE',
  reminderMinutes: 15,
  calendarSourceId: 'cal-2',
};

describe('AddEventModal copy', () => {
  it('opens as a new event with the source fields and saves a new one', async () => {
    render(<AddEventModal open onOpenChange={jest.fn()} copyFrom={source} />);
    expect(screen.getByText('New Event')).toBeTruthy();
    expect(screen.getByDisplayValue('Swim practice')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => u.startsWith('/api/events'))).toBe(true));
    const [url, init] = fetchMock.mock.calls.find(([u]) => u.startsWith('/api/events'))!;
    expect(url).toBe('/api/events');
    expect(init!.method).toBe('POST');
    const body = JSON.parse(init!.body as string);
    expect(body.id).toBeUndefined();
    expect(body).toMatchObject({
      title: 'Swim practice',
      description: 'Bring goggles',
      location: 'Community Pool',
      calendarSourceId: 'cal-2',
      reminderMinutes: 15,
      recurrenceRule: 'FREQ=WEEKLY;BYDAY=WE',
      startTime: '2026-11-18T23:00:00.000Z',
      endTime: '2026-11-19T00:00:00.000Z',
    });
  });

  it('files a copy of a read-only calendar event under the default calendar', async () => {
    render(<AddEventModal open onOpenChange={jest.fn()} copyFrom={{ ...source, calendarSourceId: 'cal-sub' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([u]) => u.startsWith('/api/events'))).toBe(true));
    const [, init] = fetchMock.mock.calls.find(([u]) => u.startsWith('/api/events'))!;
    expect(JSON.parse(init!.body as string).calendarSourceId).toBe('cal-1');
  });
});
