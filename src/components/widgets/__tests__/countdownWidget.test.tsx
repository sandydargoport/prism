/**
 * @jest-environment jsdom
 *
 * The Countdown widget (#1231) draws the number, the words and the label from
 * its layout settings, counting in the household zone, and has an empty state.
 */
import * as React from 'react';
import { render, screen } from '@testing-library/react';
import { CountdownWidget } from '../CountdownWidget';
import { WIDGET_REGISTRY } from '../widgetRegistry';

jest.mock('@/components/providers', () => ({
  ...jest.requireActual('@/components/providers'),
  useTimeFormat: () => ({ householdTimezone: 'America/Chicago' }),
}));

// 23:30 on 1 Dec in Chicago, already 2 Dec in UTC.
const NOW = new Date('2026-12-02T05:30:00Z');

describe('CountdownWidget (#1231)', () => {
  it('is in the widget registry and can hide when empty', () => {
    expect(WIDGET_REGISTRY.countdown).toMatchObject({ label: 'Countdown', canBeEmpty: true });
  });

  it('shows days until a date, counted in the household zone', () => {
    const { container } = render(<CountdownWidget now={NOW} settings={{ label: 'Vacation', date: '2026-12-13' }} />);
    expect(container.querySelector('[data-countdown-number]')?.textContent).toBe('12');
    expect(container.querySelector('[data-countdown-unit]')?.textContent).toBe('days until');
    expect(screen.getByText('Vacation')).toBeTruthy();
  });

  it('shows days since a past date', () => {
    const { container } = render(<CountdownWidget now={NOW} settings={{ label: 'the last haircut', date: '2026-11-30' }} />);
    expect(container.querySelector('[data-countdown]')?.getAttribute('data-countdown')).toBe('since');
    expect(container.querySelector('[data-countdown-number]')?.textContent).toBe('1');
    expect(container.querySelector('[data-countdown-unit]')?.textContent).toBe('day since');
  });

  it('shows hours and minutes in the last day when asked', () => {
    const { container } = render(<CountdownWidget now={NOW} settings={{ date: '2026-12-02', time: '08:00', showTime: true }} />);
    expect(container.querySelector('[data-countdown-number]')?.textContent).toBe('8 h 30 min');
  });

  it('shows the nearest of several dates big and the others as rows, passed dates last (#1594)', () => {
    const { container } = render(<CountdownWidget now={NOW} settings={{
      label: 'Vacation', date: '2026-12-13',
      more: [{ label: 'the last haircut', date: '2026-11-30' }, { label: 'Birthday', date: '2026-12-05' }, {}],
    }} />);
    expect(container.querySelector('[data-countdown-number]')?.textContent).toBe('4');
    expect(container.querySelector('[data-countdown-label]')?.textContent).toBe('Birthday');
    expect([...container.querySelectorAll('[data-countdown-row]')].map((r) => r.textContent))
      .toEqual(['Vacation in 12 days', '1 day since the last haircut']);
  });

  it('has an empty state with no date', () => {
    render(<CountdownWidget now={NOW} />);
    expect(screen.getByText('Pick a date in Edit layout')).toBeTruthy();
  });
});
