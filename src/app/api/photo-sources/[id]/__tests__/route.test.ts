/**
 * Updating a photo source (PATCH /api/photo-sources/[id]) answers with the
 * same columns as the list route, never the whole row with its tokens (#1535).
 */
const mockReturning = jest.fn();
jest.mock('sharp', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/lib/auth', () => ({
  requireAuth: () => Promise.resolve({ userId: 'u1', role: 'parent' }),
  requireRole: () => null,
}));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: () => Promise.resolve() }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));
jest.mock('@/lib/services/photo-storage', () => ({ deletePhoto: jest.fn() }));
jest.mock('@/lib/services/photo-cache', () => ({ clearSourceCache: jest.fn() }));
jest.mock('@/lib/db/client', () => ({
  db: {
    update: () => ({ set: () => ({ where: () => ({ returning: (cols?: unknown) => mockReturning(cols) }) }) }),
  },
}));

import { NextRequest } from 'next/server';
import { PATCH } from '../route';
import { photoSourceColumns } from '../../columns';

const fullRow = { id: 's1', name: 'Garden', accessToken: 'enc:fictional', refreshToken: 'enc:fictional2' };

beforeEach(() => {
  mockReturning.mockImplementation((cols?: Record<string, unknown>) => {
    if (!cols) return Promise.resolve([fullRow]);
    const picked: Record<string, unknown> = {};
    for (const k of Object.keys(cols)) if (k in fullRow) picked[k] = fullRow[k as keyof typeof fullRow];
    return Promise.resolve([picked]);
  });
});

it('returns the list columns, without tokens (#1535)', async () => {
  const res = await PATCH(
    new NextRequest('http://localhost/api/photo-sources/s1', {
      method: 'PATCH',
      body: JSON.stringify({ name: 'Garden' }),
    }),
    { params: Promise.resolve({ id: 's1' }) },
  );
  expect(res.status).toBe(200);
  const cols = mockReturning.mock.calls[0][0] as Record<string, unknown>;
  expect(Object.keys(cols).sort()).toEqual(Object.keys(photoSourceColumns()).sort());
  expect(cols).not.toHaveProperty('accessToken');
  const body = await res.json();
  expect(body).toEqual({ id: 's1', name: 'Garden' });
  expect(JSON.stringify(body)).not.toContain('enc:');
});
