/**
 * @jest-environment jsdom
 *
 * The Sun arc widget (#995) is in the widget registry with its sizes, and
 * draws the Glance sun arc: the day's path, the sun at now and today's timed
 * events as beads.
 */
import * as React from 'react';
import { render } from '@testing-library/react';
import { WIDGET_REGISTRY } from '../widgetRegistry';
import { SunArcWidget } from '../SunArcWidget';
import type { CalendarEvent } from '@/types/calendar';
import type { WeatherData } from '../WeatherWidget';

jest.mock('@/components/providers', () => ({
  ...jest.requireActual('@/components/providers'),
  useTimeFormat: () => ({ timeFormat: '12h', displayTimezone: 'UTC', householdTimezone: 'UTC' }),
}));

const NOW = new Date('2026-12-02T12:00:00Z');
const at = (h: number) => new Date(Date.UTC(2026, 11, 2, h, 0, 0));

describe('SunArcWidget (#995)', () => {
  beforeAll(() => {
    // jsdom has no layout: give the arc's box a size to draw into.
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 600 });
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 240 });
    // No canvas in jsdom: label widths fall back to an estimate.
    jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  });

  it('is in the widget registry with its sizes', () => {
    expect(WIDGET_REGISTRY.sunArc).toMatchObject({
      label: 'Sun arc',
      minW: 12,
      minH: 6,
      defaultW: 24,
      defaultH: 10,
    });
  });

  it('draws the arc, the sun and a bead for a timed event today', () => {
    const events = [{
      id: 'e1', title: 'Soccer', startTime: at(15), endTime: at(16), allDay: false,
    }] as unknown as CalendarEvent[];
    const weather = { sunrise: at(7), sunset: at(17) } as unknown as WeatherData;
    const { container } = render(<SunArcWidget now={NOW} events={events} data={weather} />);
    expect(container.querySelector('[data-widget="sunArc"]')).toBeTruthy();
    expect(container.querySelector('[data-sun-arc-box] [data-sun-arc]')).toBeTruthy();
    expect(container.querySelector('[data-arc-path]')).toBeTruthy();
    expect(container.querySelector('[data-arc-sun]')).toBeTruthy();
    expect(container.querySelector('[data-arc-bead]')).toBeTruthy();
  });
});
