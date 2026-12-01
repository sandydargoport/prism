/**
 * @jest-environment jsdom
 *
 * Light by day, dark at night (#1415): the screen is dark through its own
 * night, the night from When idle > Advanced > Night is that its idle night
 * sky and dimming go by, whether or not anyone is using it, and changes over
 * at the edge without being touched.
 */

import * as React from 'react';
import { act, renderHook } from '@testing-library/react';
import { ThemeProvider, useTheme } from '../ThemeProvider';
import { resetHouseholdDay } from '@/components/screensaver/useScreenDay';
import { resetSharedGet } from '@/lib/utils/sharedGet';

const wrapper = ({ children }: { children: React.ReactNode }) => <ThemeProvider>{children}</ThemeProvider>;

/** This screen's day: night by set times, 21:00 to 06:30 on its own clock. */
const SET_TIMES_DAY = JSON.stringify({
  day: 'dashboard', night: 'dashboard', switch: { by: 'clock', from: '21:00', to: '06:30' }, nightLevel: 0,
});

const isDark = () => document.documentElement.classList.contains('dark');

/** A local time today. */
const at = (h: number, m: number) => new Date(2026, 5, 15, h, m, 0);

describe('ThemeProvider: light by day, dark at night (#1415)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    document.documentElement.className = '';
    localStorage.clear();
    resetHouseholdDay();
    resetSharedGet();
    global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ settings: {} }) })) as unknown as typeof fetch;
    // The system says dark all the time: the screen's night decides, not the system.
    window.matchMedia = jest.fn().mockReturnValue({
      matches: true,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    }) as unknown as typeof window.matchMedia;
    localStorage.setItem('prism-screen-day', SET_TIMES_DAY);
    localStorage.setItem('prism-theme', 'dark-at-night');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('is light by day, even with the system dark', () => {
    jest.setSystemTime(at(12, 0));
    const { result } = renderHook(() => useTheme(), { wrapper });
    expect(result.current.theme).toBe('dark-at-night');
    expect(result.current.resolvedTheme).toBe('light');
    expect(isDark()).toBe(false);
  });

  it("is dark in the screen's night, and turns light at its end without a touch", () => {
    jest.setSystemTime(at(6, 28));
    const { result } = renderHook(() => useTheme(), { wrapper });
    expect(result.current.resolvedTheme).toBe('dark');
    expect(isDark()).toBe(true);
    expect(localStorage.getItem('prism-theme-night-hint')).toBe('1');

    act(() => { jest.advanceTimersByTime(3 * 60_000); });
    expect(result.current.resolvedTheme).toBe('light');
    expect(isDark()).toBe(false);
    expect(localStorage.getItem('prism-theme-night-hint')).toBe('0');
  });

  it('turns dark when night starts, and goes by the screen\'s own edges when they change', () => {
    jest.setSystemTime(at(20, 58));
    const { result } = renderHook(() => useTheme(), { wrapper });
    expect(isDark()).toBe(false);
    act(() => { jest.advanceTimersByTime(3 * 60_000); });
    expect(isDark()).toBe(true);

    // Night moved to start at 22:00: it is day again until then.
    act(() => {
      localStorage.setItem('prism-screen-day', SET_TIMES_DAY.replace('21:00', '22:00'));
      window.dispatchEvent(new StorageEvent('storage', { key: 'prism-screen-day' }));
    });
    expect(result.current.resolvedTheme).toBe('light');
  });
});
