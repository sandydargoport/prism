/**
 * @jest-environment jsdom
 *
 * Shuffle (#1113) picks a background each time the screen goes idle, never
 * the one it showed last, and the drawn backgrounds render what they show.
 */
import * as React from 'react';
import { render, renderHook } from '@testing-library/react';
import { useShuffled } from '../useScene';
import { AmbientBackdrop } from '../AmbientBackdrop';

jest.mock('@/lib/hooks/useWeather', () => ({
  useWeather: () => ({ data: { current: { condition: 'snowy' } } }),
}));
jest.mock('../useIdleBackground', () => ({ useSkyLocation: () => ({ lat: 41, lon: -87 }) }));

describe('useShuffled', () => {
  it('picks afresh each time the screen goes idle, never the same twice running', () => {
    const day = { shuffle: { day: ['weather' as const, 'gradient' as const] } };
    const { result, rerender } = renderHook(
      ({ look, state }: { look: 'shuffle' | 'dashboard'; state: 'active' | 'resting' }) => useShuffled(look, state, day),
      { initialProps: { look: 'shuffle', state: 'resting' } },
    );
    const seen = [result.current];
    for (let i = 0; i < 6; i++) {
      rerender({ look: 'dashboard', state: 'active' });
      expect(result.current).toBe('dashboard');
      rerender({ look: 'shuffle', state: 'resting' });
      seen.push(result.current);
    }
    expect(seen.every((s) => s === 'weather' || s === 'gradient')).toBe(true);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).not.toBe(seen[i - 1]);
  });

  it('passes any other look through', () => {
    const { result } = renderHook(() => useShuffled('sky', 'night', {}));
    expect(result.current).toBe('sky');
  });
});

describe('AmbientBackdrop', () => {
  it('snows on the weather sky when it is snowing', () => {
    const { container } = render(<AmbientBackdrop look="weather" night={false} lat={41} now={new Date(2027, 0, 5, 12)} />);
    expect(container.querySelector('[data-ambient]')?.getAttribute('data-ambient-particle')).toBe('snow');
    expect(container.querySelectorAll('[data-ambient-cloud]').length).toBe(7);
  });

  it('shows fireflies for the season on a summer night', () => {
    const { container } = render(<AmbientBackdrop look="seasons" night lat={41} now={new Date(2027, 6, 5, 22)} />);
    expect(container.querySelector('[data-ambient]')?.getAttribute('data-ambient-particle')).toBe('fireflies');
  });
});
