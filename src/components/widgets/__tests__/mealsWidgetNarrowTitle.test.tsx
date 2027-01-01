/**
 * @jest-environment jsdom
 */

/**
 * On a narrow Meals widget the date range goes first, so the title keeps its
 * whole word instead of being cut to "M..". jsdom cannot measure layout, so
 * this checks the classes that hide the dates in a narrow container.
 */

import * as React from 'react';
import { render, screen } from '@testing-library/react';

jest.mock('@/lib/utils', () => ({ cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
jest.mock('@/components/ui', () => ({
  Button: ({ children, onClick, ...p }: React.PropsWithChildren<React.ButtonHTMLAttributes<HTMLButtonElement>>) => (
    <button onClick={onClick} {...p}>{children}</button>
  ),
  Badge: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  UserAvatar: ({ name }: { name: string }) => <span>{name}</span>,
  Card: ({ children, className }: React.PropsWithChildren<{ className?: string }>) => <div className={className}>{children}</div>,
  CardHeader: ({ children, className }: React.PropsWithChildren<{ className?: string }>) => <div className={className}>{children}</div>,
  CardTitle: ({ children, className }: React.PropsWithChildren<{ className?: string }>) => <div className={className}>{children}</div>,
  CardContent: ({ children, className }: React.PropsWithChildren<{ className?: string }>) => <div className={className}>{children}</div>,
}));
jest.mock('@/components/ui/input', () => ({ Input: () => <input /> }));
jest.mock('@/components/ui/Emoji', () => ({ Emoji: () => null }));
jest.mock('@/lib/hooks/useWeekStartsOn', () => ({
  useWeekStartsOn: () => ({ weekStartsOn: 0, setWeekStartsOn: jest.fn(), loading: false }),
}));

import { MealsWidget } from '../MealsWidget';

describe('MealsWidget date range on a narrow widget (#1667)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 9, 3, 12, 0, 0));
  });
  afterEach(() => jest.useRealTimers());

  it('hides the date range below the container width where it fits beside the title', () => {
    render(<MealsWidget meals={[]} />);
    const dates = screen.getByText('Sep 27 - Oct 3');
    expect(dates.className).toContain('hidden');
    expect(dates.className).toContain('@xl:inline');
    // The @xl query measures the nearest @container ancestor, which must be the
    // widget root that also holds the title, not some inner element.
    const measured = dates.closest('.\\@container');
    expect(measured).not.toBeNull();
    expect(measured?.contains(screen.getByText('Meals'))).toBe(true);
  });
});
