/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react';
import enMessages from '@/i18n/messages/en.json';
import deMessages from '@/i18n/messages/de.json';
import type { Goal, GoalChild } from '@/lib/hooks/useGoals';

let activeMessages: Record<string, Record<string, string>> = enMessages as unknown as Record<
  string,
  Record<string, string>
>;

jest.mock('next-intl', () => ({
  useTranslations: (namespace: string) => (key: string, values?: Record<string, unknown>) => {
    let text = activeMessages[namespace]?.[key] ?? `${namespace}.${key}`;
    if (values) {
      for (const [k, v] of Object.entries(values)) {
        text = text.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
      }
    }
    return text;
  },
}));

import { PointsWidget } from '../PointsWidget';

const sampleChild: GoalChild = {
  userId: 'child-1',
  name: 'Mia',
  color: '#3b82f6',
  counters: { weekly: 5, monthly: 10, yearly: 40 },
};

const sampleGoal: Goal = {
  id: 'goal-1',
  name: 'Movie night',
  emoji: '🎬',
  pointCost: 20,
  priority: 1,
  fullyAchieved: false,
  recurring: false,
  active: true,
  lastResetAt: '2026-12-01T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
};

describe('PointsWidget i18n', () => {
  it('renders empty state in German when Deutsch is selected', () => {
    activeMessages = deMessages as unknown as Record<string, Record<string, string>>;
    render(<PointsWidget goals={[]} progress={{}} goalChildren={[]} />);

    expect(screen.getByText('Punkte')).not.toBeNull();
    expect(screen.getByText('Noch keine Ziele')).not.toBeNull();
  });

  it('renders weekly counter and point cost in German', () => {
    activeMessages = deMessages as unknown as Record<string, Record<string, string>>;
    render(
      <PointsWidget
        goals={[sampleGoal]}
        progress={{ 'child-1': { 'goal-1': { allocated: 10, achieved: false } as never } }}
        goalChildren={[sampleChild]}
      />
    );

    expect(screen.getByText('Punkte')).not.toBeNull();
    expect(screen.getByText('5/Wo.')).not.toBeNull();
    expect(screen.getByText('20 Pkt.')).not.toBeNull();
  });

  it('renders English strings when English is selected', () => {
    activeMessages = enMessages as unknown as Record<string, Record<string, string>>;
    render(<PointsWidget goals={[sampleGoal]} progress={{}} goalChildren={[sampleChild]} />);

    expect(screen.getByText('Points')).not.toBeNull();
    expect(screen.getByText('5/wk')).not.toBeNull();
    expect(screen.getByText('20pts')).not.toBeNull();
  });
});
