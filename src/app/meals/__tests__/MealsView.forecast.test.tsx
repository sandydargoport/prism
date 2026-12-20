/**
 * @jest-environment jsdom
 */

// The Meals page shows each day's forecast beside its heading (#1251):
// upcoming days in the forecast get the icon and high/low; past days, days
// beyond the forecast and no weather configured show nothing.

import React from 'react';
import { render, screen } from '@testing-library/react';
import { addDays, format } from 'date-fns';

// Week of Mon 2026-12-14; "today" is Wed 2026-12-16.
const WEEK = new Date(2026, 11, 14);
const TODAY = new Date(2026, 11, 16);
const utcMidnight = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));

let mockWeather: unknown = null;

jest.mock('@/lib/hooks/useWeather', () => ({
  useWeather: () => ({ data: mockWeather, loading: false, error: null, refresh: jest.fn() }),
}));
jest.mock('@/lib/hooks/useIsMobile', () => ({ useIsMobile: () => false }));
jest.mock('@/lib/hooks/usePageAdd', () => ({ usePageAdd: () => undefined }));
jest.mock('@/lib/hooks/useRecipes', () => ({ useRecipes: () => ({ recipes: [] }) }));
jest.mock('@/components/providers', () => ({
  useAuth: () => ({ requireAuth: jest.fn() }),
  useTimeFormat: () => ({ formatTime: () => '' }),
}));
jest.mock('@/components/layout', () => ({
  PageWrapper: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SubpageHeader: () => null,
  FilterBar: () => null,
}));
jest.mock('@/components/sync/RecipeSyncModal', () => ({ RecipeSyncModal: () => null }));
jest.mock('../useMealsViewData', () => ({
  useMealsViewData: () => ({
    weekStartsOn: 1, today: TODAY, currentWeek: WEEK, weekOfString: '2026-12-14', loading: false,
    showAddModal: false, setShowAddModal: jest.fn(),
    selectedDay: null, setSelectedDay: jest.fn(),
    editingMeal: null, setEditingMeal: jest.fn(),
    goToPreviousWeek: jest.fn(), goToNextWeek: jest.fn(), goToThisWeek: jest.fn(), isCurrentWeek: true,
    mealsByDay: {},
    markCooked: jest.fn(), unmarkCooked: jest.fn(), deleteMeal: jest.fn(), addMeal: jest.fn(),
    editMeal: jest.fn(), handleDropMeal: jest.fn(), refresh: jest.fn(),
    totalMeals: 0, cookedMeals: 0,
    confirmDialogProps: { open: false, onOpenChange: jest.fn(), title: '', onConfirm: jest.fn() },
  }),
}));

import { MealsView } from '../MealsView';

function forecastFor(dates: Date[]) {
  return {
    lastUpdated: new Date(),
    forecast: dates.map((d, i) => ({
      date: utcMidnight(d), dayName: format(d, 'EEE'), high: 50 + i + 0.4, low: 40 + i, condition: 'rainy',
    })),
  };
}

function rowFor(date: Date): HTMLElement {
  const label = format(date, 'MMM d');
  const row = screen.getByText(label).closest('[data-meal-day]');
  if (!row) throw new Error(`no row for ${label}`);
  return row as HTMLElement;
}

describe('Meals page forecast (#1251)', () => {
  beforeAll(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 16, 9));
  });
  afterAll(() => jest.useRealTimers());

  it('shows icon and high/low on upcoming forecast days, nothing on past or out-of-range days', () => {
    // Forecast covers Mon (past) through Fri; Sat and Sun are beyond it.
    mockWeather = forecastFor([0, 1, 2, 3, 4].map((i) => addDays(WEEK, i)));
    render(<MealsView />);

    const today = rowFor(TODAY).querySelector('[data-meals-day-forecast]');
    expect(today).not.toBeNull();
    expect(today!.textContent).toBe('52°/42°');
    expect(today!.querySelector('svg')).not.toBeNull();
    expect(rowFor(addDays(WEEK, 4)).querySelector('[data-meals-day-forecast]')!.textContent).toBe('54°/44°');

    for (const past of [WEEK, addDays(WEEK, 1)]) {
      expect(rowFor(past).querySelector('[data-meals-day-forecast]')).toBeNull();
    }
    for (const beyond of [addDays(WEEK, 5), addDays(WEEK, 6)]) {
      expect(rowFor(beyond).querySelector('[data-meals-day-forecast]')).toBeNull();
    }
  });

  it('shows no forecast when no weather is configured', () => {
    mockWeather = null;
    const { container } = render(<MealsView />);
    expect(container.querySelector('[data-meals-day-forecast]')).toBeNull();
    expect(screen.getByText(format(TODAY, 'MMM d'))).toBeTruthy();
  });
});
