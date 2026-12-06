/**
 * The postpone and skip routes (#1185): who may do each, and what they pass
 * on. The scheduling itself is tested in services/__tests__/choreRounds.
 */
import { NextResponse } from 'next/server';

const mockRequireAuth = jest.fn();
const mockRequireEveryday = jest.fn();
const mockPostpone = jest.fn();
const mockSkip = jest.fn();
const mockLogWall = jest.fn();

jest.mock('@/lib/auth', () => ({
  requireAuth: () => mockRequireAuth(),
  requireRole: (auth: { role: string }, perm: string) =>
    perm === 'canApproveChores' && auth.role !== 'parent'
      ? NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      : null,
}));
jest.mock('@/lib/auth/everydayAuth', () => ({
  requireEverydayAuth: () => mockRequireEveryday(),
  logWallChange: (...a: unknown[]) => mockLogWall(...a),
}));
jest.mock('@/lib/cache/rateLimit', () => ({ rateLimitGuard: jest.fn().mockResolvedValue(null) }));
jest.mock('@/lib/householdTimezone', () => ({ getHouseholdTimezone: jest.fn().mockResolvedValue('UTC') }));
jest.mock('@/lib/utils/zonedDate', () => ({ todayKey: () => '2026-11-30' }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));
jest.mock('@/lib/services/loadRoundChore', () => ({
  loadRoundChore: jest.fn(async (id: string) => (id === 'missing' ? null : { id, frequency: 'weekly', nextDue: '2026-11-30', roundDue: null })),
}));
jest.mock('@/lib/services/choreRounds', () => ({
  postponeRound: (...a: unknown[]) => mockPostpone(...a),
  skipRound: (...a: unknown[]) => mockSkip(...a),
}));

import { POST as postpone } from '../[id]/postpone/route';
import { POST as skip } from '../[id]/skip/route';

const params = (id = 'c1') => ({ params: Promise.resolve({ id }) });
const body = (b: unknown) => new Request('http://x', { method: 'POST', body: JSON.stringify(b) }) as never;

beforeEach(() => {
  jest.clearAllMocks();
  mockPostpone.mockResolvedValue({ nextDue: '2026-12-01' });
  mockSkip.mockResolvedValue({ nextDue: '2026-12-07' });
});

describe('POST /api/chores/[id]/skip', () => {
  it('lets a parent skip, recorded as them', async () => {
    mockRequireAuth.mockResolvedValue({ userId: 'parent-1', role: 'parent' });
    const res = await skip(body({}), params());
    expect(res.status).toBe(200);
    expect(mockSkip).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }), 'parent-1', '2026-11-30');
  });

  it('refuses a child', async () => {
    mockRequireAuth.mockResolvedValue({ userId: 'child-1', role: 'child' });
    expect((await skip(body({}), params())).status).toBe(403);
    expect(mockSkip).not.toHaveBeenCalled();
  });

  it('refuses the wall without a sign-in', async () => {
    mockRequireAuth.mockResolvedValue(NextResponse.json({ error: 'Authentication required' }, { status: 401 }));
    expect((await skip(body({}), params())).status).toBe(401);
    expect(mockSkip).not.toHaveBeenCalled();
  });

  it('answers 404 for a chore that is gone', async () => {
    mockRequireAuth.mockResolvedValue({ userId: 'parent-1', role: 'parent' });
    expect((await skip(body({}), params('missing'))).status).toBe(404);
  });
});

describe('POST /api/chores/[id]/postpone', () => {
  it('lets a child postpone by a day, recorded as them', async () => {
    mockRequireEveryday.mockResolvedValue({ userId: 'child-1', role: 'child' });
    const res = await postpone(body({ by: 'day' }), params());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ nextDue: '2026-12-01' });
    expect(mockPostpone).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1' }), 'day', 'child-1', '2026-11-30');
  });

  it('records the wall as nobody, and logs it', async () => {
    mockRequireEveryday.mockResolvedValue({ userId: 'display', role: 'guest', wall: true });
    await postpone(body({ by: 'week' }), params());
    expect(mockPostpone).toHaveBeenCalledWith(expect.anything(), 'week', null, '2026-11-30');
    expect(mockLogWall).toHaveBeenCalledWith('chore-postpone', 'chore', 'c1', expect.any(String));
  });

  it('refuses anything but a day or a week', async () => {
    mockRequireEveryday.mockResolvedValue({ userId: 'child-1', role: 'child' });
    expect((await postpone(body({ by: 'month' }), params())).status).toBe(400);
    expect(mockPostpone).not.toHaveBeenCalled();
  });
});
