/**
 * Postponing and skipping a chore's round (#1185). The chore keeps its usual
 * repeat: the round after a postponed or skipped one is due on its normal
 * day. A skip earns nothing: it writes no completion, only a History event.
 */
const updates: Array<Record<string, unknown>> = [];
const inserts: Array<{ table: unknown; values: Record<string, unknown> }> = [];

jest.mock('@/lib/db/schema', () => ({
  chores: { name: 'chores', id: 'id' },
  choreCompletions: { name: 'chore_completions' },
  choreRoundEvents: { name: 'chore_round_events' },
}));
jest.mock('@/lib/db/client', () => {
  const tx = {
    update: () => ({ set: (v: Record<string, unknown>) => ({ where: async () => { updates.push(v); } }) }),
    insert: (table: unknown) => ({ values: async (values: Record<string, unknown>) => { inserts.push({ table, values }); } }),
  };
  return { db: { transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) } };
});
jest.mock('@/lib/auth', () => ({ requireRole: jest.fn() }));
jest.mock('@/lib/householdTimezone', () => ({ getHouseholdTimezone: jest.fn() }));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: jest.fn() }));
jest.mock('@/lib/services/auditLog', () => ({ logActivity: jest.fn() }));

import { choreRoundEvents } from '@/lib/db/schema';
import { postponeRound, skipRound, postponedDue, dueAfterSkip, type RoundChore } from '../choreRounds';
import { nextRoundAfter, scheduleAfterApprovedTick, type CompletableChore } from '../choreCompletion';

// Mon 2026-11-30, Tue 12-01, Mon 12-07, Tue 12-08, Mon 12-14.
const weekly = (over: Partial<RoundChore> = {}): RoundChore => ({
  id: 'c1', frequency: 'weekly', customIntervalDays: null, startDay: '1', nextDue: '2026-11-30', roundDue: null, ...over,
});

beforeEach(() => { updates.length = 0; inserts.length = 0; });

describe('postponing a round', () => {
  it('moves it a day or a week from its due day', () => {
    expect(postponedDue(weekly(), 'day', '2026-11-30')).toBe('2026-12-01');
    expect(postponedDue(weekly(), 'week', '2026-11-30')).toBe('2026-12-07');
  });

  it('moves a late round from today, never into the past', () => {
    expect(postponedDue(weekly({ nextDue: '2026-11-23' }), 'day', '2026-11-30')).toBe('2026-12-01');
  });

  it('keeps the round\'s normal day, the first time only, and records who did it', async () => {
    await postponeRound(weekly(), 'day', 'parent-1', '2026-11-30');
    expect(updates[0]).toMatchObject({ nextDue: '2026-12-01', roundDue: '2026-11-30' });
    expect(inserts).toEqual([{ table: choreRoundEvents, values: expect.objectContaining({ action: 'postponed', byUser: 'parent-1', dueWas: '2026-11-30', dueNow: '2026-12-01' }) }]);

    await postponeRound(weekly({ nextDue: '2026-12-01', roundDue: '2026-11-30' }), 'day', null, '2026-11-30');
    expect(updates[1]).toMatchObject({ nextDue: '2026-12-02', roundDue: '2026-11-30' });
  });
});

describe('the round after a postponed one', () => {
  const done = (over: Partial<CompletableChore>): CompletableChore => ({
    id: 'c1', title: 'Bins', pointValue: 5, frequency: 'weekly', customIntervalDays: null, startDay: '1', ...over,
  });
  const reader = {} as never;

  it('a weekly chore normally due Monday, done on Tuesday, is next due the Monday after', async () => {
    expect(await scheduleAfterApprovedTick(reader, done({ roundDue: '2026-11-30' }), '2026-12-01', 'UTC'))
      .toEqual({ nextDue: '2026-12-07', roundDue: null });
  });

  it('postponed a week and done then, the next round is the week after, not the same day', async () => {
    expect(await scheduleAfterApprovedTick(reader, done({ roundDue: '2026-11-30' }), '2026-12-07', 'UTC'))
      .toEqual({ nextDue: '2026-12-14', roundDue: null });
  });

  it('a chore every 3 days keeps its rhythm: due the 30th, postponed, done the 1st, next due the 3rd', async () => {
    const custom = done({ frequency: 'custom', customIntervalDays: 3, startDay: null, roundDue: '2026-11-30' });
    expect(await scheduleAfterApprovedTick(reader, custom, '2026-12-01', 'UTC')).toEqual({ nextDue: '2026-12-03', roundDue: null });
    expect(nextRoundAfter(custom, '2026-11-30', '2026-12-05')).toBe('2026-12-06');
  });

  it('without a postpone, counts from the day it was done, as before', async () => {
    const custom = done({ frequency: 'custom', customIntervalDays: 3, startDay: null });
    expect((await scheduleAfterApprovedTick(reader, custom, '2026-12-01', 'UTC')).nextDue).toBe('2026-12-04');
  });
});

describe('skipping a round', () => {
  it('sends the next round to its normal day and clears a postpone', async () => {
    expect(dueAfterSkip(weekly(), '2026-11-30')).toBe('2026-12-07');
    expect(dueAfterSkip(weekly({ nextDue: '2026-12-02', roundDue: '2026-11-30' }), '2026-12-01')).toBe('2026-12-07');

    await skipRound(weekly({ nextDue: '2026-12-02', roundDue: '2026-11-30' }), 'parent-1', '2026-12-01');
    expect(updates[0]).toMatchObject({ nextDue: '2026-12-07', roundDue: null });
  });

  it('earns nothing: no completion, only a skipped event with who did it', async () => {
    await skipRound(weekly(), 'parent-1', '2026-11-30');
    expect(inserts).toHaveLength(1);
    expect(inserts[0]!.table).toBe(choreRoundEvents);
    expect(inserts[0]!.values).toMatchObject({ action: 'skipped', byUser: 'parent-1' });
    expect(updates[0]).not.toHaveProperty('lastCompleted');
  });
});
