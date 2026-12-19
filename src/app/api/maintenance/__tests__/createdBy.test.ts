/**
 * @jest-environment node
 *
 * POST /api/maintenance records the signed-in caller as the owner, never a
 * createdBy sent in the body (#1535).
 */
const mockInsertValues = jest.fn();

jest.mock('@/lib/auth', () => ({
  requireAuth: () => Promise.resolve({ userId: '00000000-0000-4000-8000-0000000000a1', role: 'parent' }),
  requireRole: () => null,
  getDisplayAuth: () => Promise.resolve(null),
}));
jest.mock('@/lib/db/client', () => ({
  db: {
    insert: () => ({
      values: (v: Record<string, unknown>) => {
        mockInsertValues(v);
        return { returning: async () => [{ id: 'm1', createdAt: new Date('2026-12-01T00:00:00Z'), ...v }] };
      },
    }),
  },
}));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: jest.fn() }));
jest.mock('@/lib/cache/redis', () => ({ getCached: jest.fn(), invalidateCache: jest.fn() }));
jest.mock('@/lib/services/auditLog', () => ({ logActivity: jest.fn() }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));

import { NextRequest } from 'next/server';
import { POST } from '../route';

it('takes the owner from the session', async () => {
  const res = await POST(new NextRequest('http://localhost/api/maintenance', {
    method: 'POST',
    body: JSON.stringify({
      title: 'Change the furnace filter',
      category: 'home',
      schedule: 'quarterly',
      nextDue: '2027-01-15',
      createdBy: '00000000-0000-4000-8000-0000000000bb',
    }),
  }));
  expect(res.status).toBeLessThan(300);
  expect(mockInsertValues).toHaveBeenCalledWith(expect.objectContaining({
    createdBy: '00000000-0000-4000-8000-0000000000a1',
  }));
});
