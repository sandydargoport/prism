/**
 * @jest-environment node
 */
import { NextRequest, NextResponse } from 'next/server';

const mockSelect = jest.fn();
const mockRequireAuth = jest.fn();
const mockGetDisplayAuth = jest.fn();

jest.mock('@/lib/db/client', () => ({
  db: { select: (...a: unknown[]) => mockSelect(...a) },
}));
jest.mock('@/lib/db/schema', () => ({
  maintenanceReminders: { id: 'id', nextDue: 'nextDue', assignedTo: 'assignedTo', category: 'category' },
  users: { id: 'id', name: 'name', color: 'color' },
}));
jest.mock('@/lib/auth', () => ({
  requireAuth: (...a: unknown[]) => mockRequireAuth(...a),
  getDisplayAuth: (...a: unknown[]) => mockGetDisplayAuth(...a),
}));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));
jest.mock('@/lib/householdTimezone', () => ({ getHouseholdTimezone: jest.fn().mockResolvedValue('UTC') }));

import { GET } from '../route';

const row = {
  id: 'm1', title: 'Replace furnace filter', category: 'home', description: null,
  schedule: 'monthly', customIntervalDays: null, lastCompleted: null,
  nextDue: '2020-01-01', notes: null, createdAt: new Date('2019-12-01T00:00:00Z'),
  assignedUserId: null, assignedUserName: null, assignedUserColor: null,
};

describe('GET /api/maintenance on a display with nobody signed in', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // No user session: requireAuth would refuse.
    mockRequireAuth.mockResolvedValue(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));
    const chain: Record<string, unknown> = {};
    chain.from = () => chain;
    chain.leftJoin = () => chain;
    chain.orderBy = () => Object.assign(Promise.resolve([row]), { where: () => Promise.resolve([row]) });
    mockSelect.mockReturnValue(chain);
  });

  it('returns overdue reminders through display auth', async () => {
    mockGetDisplayAuth.mockResolvedValue({ userId: null, role: 'display' });
    const res = await GET(new NextRequest('http://localhost/api/maintenance'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.reminders).toHaveLength(1);
    expect(body.reminders[0].title).toBe('Replace furnace filter');
  });

  it('returns an empty list when there is no display auth either', async () => {
    mockGetDisplayAuth.mockResolvedValue(null);
    const res = await GET(new NextRequest('http://localhost/api/maintenance'));
    expect(res.status).toBe(200);
    expect((await res.json()).reminders).toEqual([]);
  });
});
