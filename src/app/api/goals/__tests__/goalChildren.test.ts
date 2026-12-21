/**
 * Per-child goals (#1288): a goal for one child fills only from that child's
 * points, a goal for everyone fills from each child's as before, and a goal
 * is fully achieved when the children it is for have all reached it.
 */
const mockSelects: unknown[][] = [];

jest.mock('@/lib/auth', () => ({
  getDisplayAuth: async () => ({ userId: 'parent' }),
  requireAuth: jest.fn(),
  requireRole: jest.fn(),
}));
jest.mock('@/lib/cache/redis', () => ({ getCached: (_k: string, fn: () => unknown) => fn() }));
jest.mock('@/lib/householdTimezone', () => ({ getHouseholdTimezone: async () => 'America/Chicago' }));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: jest.fn() }));
jest.mock('@/lib/cache/rateLimit', () => ({ rateLimitGuard: jest.fn() }));
jest.mock('@/lib/db/client', () => {
  // Each select returns the next rows, whether or not it is filtered or ordered.
  const next = () => Promise.resolve(mockSelects.shift() ?? []);
  return { db: { select: () => ({ from: () => chainLazy() }) } };
  function chainLazy() {
    let p: Promise<unknown> | null = null;
    const run = () => (p ??= next());
    return {
      then: (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => run().then(a, b),
      where: () => ({
        then: (a: (v: unknown) => unknown, b?: (e: unknown) => unknown) => run().then(a, b),
        orderBy: () => run(),
      }),
      orderBy: () => run(),
    };
  }
});

import { GET } from '../route';

const now = new Date();
const old = new Date('2020-01-01T00:00:00Z');
const goal = (id: string, priority: number, childIds: string[] | null) => ({
  id, name: id, description: null, pointCost: 10, emoji: null, priority, recurring: false,
  recurrencePeriod: null, active: true, lastResetAt: old, createdAt: old, childIds,
});

it('fills a goal only from the points of the children it is for', async () => {
  mockSelects.push(
    [], // weekStartsOn setting
    [goal('bike', 1, ['ava']), goal('movie', 2, null)], // goals by priority
    [{ id: 'ava', name: 'Ava', color: '#f00' }, { id: 'ben', name: 'Ben', color: '#00f' }],
    [
      { completedBy: 'ava', pointsAwarded: 10, completedAt: now },
      { completedBy: 'ben', pointsAwarded: 10, completedAt: now },
    ],
    [], // achievements
  );
  const res = await GET(new Request('http://x/api/goals') as never);
  const body = await res.json();
  // Ava's 10 fill her bike; Ben's skip it and fill the movie.
  expect(body.progress.ava).toEqual({ bike: { allocated: 10, achieved: true }, movie: { allocated: 0, achieved: false } });
  expect(body.progress.ben).toEqual({ movie: { allocated: 10, achieved: true } });
  const byId = Object.fromEntries(body.goals.map((g: { id: string }) => [g.id, g]));
  expect(byId.bike).toMatchObject({ childIds: ['ava'], fullyAchieved: true });
  expect(byId.movie).toMatchObject({ childIds: null, fullyAchieved: false });
});

it('spends one child\'s redeemed points only, and reports how often each reached each goal (#1611, #1612)', async () => {
  mockSelects.push(
    [],
    [goal('movie', 1, null)],
    [{ id: 'ava', name: 'Ava', color: '#f00' }, { id: 'ben', name: 'Ben', color: '#00f' }],
    [
      { completedBy: 'ava', pointsAwarded: 10, completedAt: now },
      { completedBy: 'ben', pointsAwarded: 10, completedAt: now },
    ],
    [], // achievements
    [{ goalId: 'movie', userId: 'ava', points: 10, redeemedAt: new Date(now.getTime() + 1000) }], // Ava redeemed it once
  );
  const res = await GET(new Request('http://x/api/goals') as never);
  const body = await res.json();
  expect(body.progress.ava.movie).toEqual({ allocated: 0, achieved: false });
  expect(body.progress.ben.movie).toEqual({ allocated: 10, achieved: true });
  expect(body.history).toEqual({ ava: { movie: 1 }, ben: { movie: 0 } });
});
