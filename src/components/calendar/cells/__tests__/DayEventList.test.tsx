/**
 * @jest-environment jsdom
 */

import * as React from 'react';
import { act, cleanup, render } from '@testing-library/react';
import { DayEventList } from '../DayEventList';
import type { CalendarEvent } from '@/types/calendar';

jest.mock('@/components/providers', () => ({
  useTimeFormat: () => ({ timeFormat: '24h', displayTimezone: 'UTC' }),
}));
jest.mock('next-intl', () => ({
  useLocale: () => 'en',
  useTranslations: () => (key: string, o?: { count?: number }) => `${key}:${o?.count ?? ''}`,
}));

// Rendered sizes jsdom cannot lay out: the day's list area and the "+N" row.
// Numbers from a 3 Months day at 1080p: a 24px event row, a 2.75px gap and a
// 19.5px "+N" row.
const CHIP = { height: 24, gap: 2.75 };
const TRIGGER = 19.5;
let listHeight = 0;

function rect(height: number): DOMRect {
  return { x: 0, y: 0, top: 0, left: 0, right: 80, bottom: height, width: 80, height, toJSON: () => ({}) } as DOMRect;
}

beforeAll(() => {
  // Never fires: the first measurement each element takes is all these need.
  global.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    if (this.firstElementChild?.hasAttribute('data-day-overflow')) return rect(TRIGGER);
    if (this.className.includes('overflow-hidden')) return rect(listHeight);
    return rect(0);
  });
});

afterEach(cleanup);

const events: CalendarEvent[] = Array.from({ length: 6 }, (_, i) => ({
  id: `e${i}`,
  title: `Event ${i + 1}`,
  startTime: new Date(Date.UTC(2031, 2, 14, 7 + i)),
  endTime: new Date(Date.UTC(2031, 2, 14, 7 + i, 30)),
  allDay: false,
  color: '#5b7fea',
  calendarName: 'Family',
  calendarId: 'family',
}));

function shownAndFolded(container: HTMLElement) {
  const trigger = container.querySelector('[data-day-overflow]');
  return { shown: container.querySelectorAll('li').length, folded: trigger?.textContent ?? null };
}

async function renderDay(height: number) {
  listHeight = height;
  const view = render(
    <DayEventList date={new Date(2031, 2, 14)} events={events} chip={CHIP} onEventClick={() => {}} compact showTime={false} short />,
  );
  await act(async () => {});
  return shownAndFolded(view.container);
}

describe('DayEventList', () => {
  it('shows an event that fits above the "+N" row rather than folding it (#1414)', async () => {
    // Two events and the "+N" row take 2 x 24 + 2 x 2.75 + 19.5 = 73px. With
    // the "+N" row reserved as if it were an event row (24px), 75px held one.
    expect(await renderDay(75)).toEqual({ shown: 2, folded: '+4' });
  });

  it('folds the event that would push the "+N" row out of the cell', async () => {
    // 72.33px: the 1080p cell the issue measured. A second event needs 73px.
    expect(await renderDay(72.33)).toEqual({ shown: 1, folded: '+5' });
  });

  it('shows every event when they fit without a "+N" row', async () => {
    // Six rows: 6 x 24 + 5 x 2.75 = 157.75px.
    expect(await renderDay(158)).toEqual({ shown: 6, folded: null });
  });

  // 3 Months at 720p in a six-week month leaves a day about 12px under its
  // number: not room for the "+N" row, which spilled out of the cell (#1443).
  describe('with a slot beside the day number', () => {
    async function renderCell(height: number) {
      listHeight = height;
      const view = render(
        <div>
          <div><span>14</span><span data-day-fold-slot /></div>
          <DayEventList date={new Date(2031, 2, 14)} events={events} chip={CHIP} onEventClick={() => {}} compact showTime={false} short foldSlot="[data-day-fold-slot]" />
        </div>,
      );
      await act(async () => {});
      const slot = view.container.querySelector('[data-day-fold-slot]')!;
      return { ...shownAndFolded(view.container), inSlot: !!slot.querySelector('[data-day-overflow]') };
    }

    it('puts "+N" beside the number when the list has no room for an event row', async () => {
      expect(await renderCell(12)).toEqual({ shown: 0, folded: '+6', inSlot: true });
    });

    it('keeps "+N" under the events when one fits', async () => {
      expect(await renderCell(75)).toEqual({ shown: 2, folded: '+4', inSlot: false });
    });
  });
});
