/**
 * /api/chores/categories (#841): list, add, rename, change emoji, delete.
 * Deleting a custom category moves its chores to Other.
 */
import { NextRequest, NextResponse } from 'next/server';

let stored: Array<{ key: string; label: string; emoji: string; sortOrder: number }> = [];
const mockInsertValues = jest.fn();
const mockUpdateSet = jest.fn();
const mockChoreUpdateSet = jest.fn();
const mockDeleted = jest.fn();

jest.mock('@/lib/db/client', () => ({
  db: {
    select: () => ({ from: () => Promise.resolve(stored) }),
    insert: () => ({
      values: (v: Record<string, unknown>) => {
        mockInsertValues(v);
        const p = Promise.resolve();
        return Object.assign(p, { returning: () => Promise.resolve([{ ...v }]) });
      },
    }),
    update: () => ({ set: (v: unknown) => { mockUpdateSet(v); return { where: () => Promise.resolve() }; } }),
    transaction: (fn: (tx: unknown) => unknown) => fn({
      delete: () => ({ where: () => ({ returning: () => Promise.resolve(mockDeleted()) }) }),
      update: () => ({
        set: (v: unknown) => {
          mockChoreUpdateSet(v);
          return { where: () => ({ returning: () => Promise.resolve([{ id: 'a' }, { id: 'b' }]) }) };
        },
      }),
    }),
  },
}));
jest.mock('@/lib/db/schema', () => ({
  choreCategories: { key: 'key' },
  chores: { category: 'category', id: 'id' },
}));
jest.mock('drizzle-orm', () => ({ eq: jest.fn() }));

const mockRequireAuth = jest.fn();
const mockRequireRole = jest.fn();
jest.mock('@/lib/auth', () => ({
  getDisplayAuth: () => Promise.resolve({ userId: 'p1', role: 'parent' }),
  requireAuth: () => mockRequireAuth(),
  requireRole: (...a: unknown[]) => mockRequireRole(...a),
}));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: jest.fn() }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));

import { GET, POST } from '../categories/route';
import { PATCH, DELETE } from '../categories/[key]/route';

const req = (method: string, body?: object) => new NextRequest('http://localhost/api/chores/categories', {
  method, body: body ? JSON.stringify(body) : undefined, headers: { 'Content-Type': 'application/json' },
});
const params = (key: string) => ({ params: Promise.resolve({ key }) });

beforeEach(() => {
  jest.clearAllMocks();
  stored = [];
  mockRequireAuth.mockResolvedValue({ userId: 'p1', role: 'parent' });
  mockRequireRole.mockReturnValue(null);
  mockDeleted.mockReturnValue([{ key: 'car-care' }]);
});

describe('GET /api/chores/categories', () => {
  it('merges stored rows with the built-ins', async () => {
    stored = [{ key: 'car-care', label: 'Car care', emoji: '🚗', sortOrder: 1 }, { key: 'yard', label: 'Yard', emoji: '🌻', sortOrder: 0 }];
    const data = await (await GET()).json();
    const keys = data.categories.map((c: { key: string }) => c.key);
    expect(keys).toContain('car-care');
    expect(keys[keys.length - 1]).toBe('other');
    expect(data.categories.find((c: { key: string }) => c.key === 'yard').emoji).toBe('🌻');
  });
});

describe('POST /api/chores/categories', () => {
  it('adds a custom category with a key made from its name', async () => {
    const res = await POST(req('POST', { label: 'Car Care', emoji: '🚗' }));
    expect(res.status).toBe(201);
    expect(mockInsertValues).toHaveBeenCalledWith(expect.objectContaining({ key: 'car-care', label: 'Car Care', emoji: '🚗' }));
  });

  it('refuses a name a category already has', async () => {
    expect((await POST(req('POST', { label: 'laundry', emoji: '🧦' }))).status).toBe(409);
    expect(mockInsertValues).not.toHaveBeenCalled();
  });

  it('is for parents only', async () => {
    mockRequireRole.mockReturnValue(NextResponse.json({ error: 'no' }, { status: 403 }));
    expect((await POST(req('POST', { label: 'Car care', emoji: '🚗' }))).status).toBe(403);
    expect(mockInsertValues).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/chores/categories/[key]', () => {
  it('stores an emoji override for a built-in the first time', async () => {
    const res = await PATCH(req('PATCH', { emoji: '🧽' }), params('cleaning'));
    expect(res.status).toBe(200);
    expect(mockInsertValues).toHaveBeenCalledWith({ key: 'cleaning', label: 'Cleaning', emoji: '🧽' });
  });

  it('will not rename a built-in', async () => {
    expect((await PATCH(req('PATCH', { label: 'Tidying' }), params('cleaning'))).status).toBe(400);
  });

  it('renames a custom category', async () => {
    stored = [{ key: 'car-care', label: 'Car care', emoji: '🚗', sortOrder: 1 }];
    const res = await PATCH(req('PATCH', { label: 'Garage' }), params('car-care'));
    expect(res.status).toBe(200);
    expect(mockUpdateSet).toHaveBeenCalledWith(expect.objectContaining({ label: 'Garage' }));
  });

  it('answers 404 for an unknown custom key', async () => {
    expect((await PATCH(req('PATCH', { emoji: '🚗' }), params('nope'))).status).toBe(404);
  });
});

describe('DELETE /api/chores/categories/[key]', () => {
  it('moves the category\'s chores to Other', async () => {
    const res = await DELETE(req('DELETE'), params('car-care'));
    expect(res.status).toBe(200);
    expect(mockChoreUpdateSet).toHaveBeenCalledWith(expect.objectContaining({ category: 'other' }));
    expect((await res.json()).movedToOther).toBe(2);
  });

  it('will not delete a built-in', async () => {
    expect((await DELETE(req('DELETE'), params('other'))).status).toBe(400);
    expect(mockChoreUpdateSet).not.toHaveBeenCalled();
  });

  it('answers 404 when nothing was deleted', async () => {
    mockDeleted.mockReturnValue([]);
    expect((await DELETE(req('DELETE'), params('car-care'))).status).toBe(404);
  });
});
