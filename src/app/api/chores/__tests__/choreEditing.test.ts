/**
 * Who may add, edit and delete a chore: a parent. The Chores page says "Only
 * parents can add chores" (and edit, and delete); these routes answer the same
 * way whatever sends the request. Roles are judged by the real permission
 * table, so a change to the routes' permission or to the table shows up here.
 */

import { NextRequest, NextResponse } from 'next/server';
import { PERMISSIONS, type RolePermissions } from '@/types/user';

type Role = 'parent' | 'child' | 'guest';

// --- DB mock: records writes, answers each query from a queue ---
let queryResults: unknown[][] = [];
let writes: string[] = [];

function makeChain() {
  const proxy: unknown = new Proxy({}, {
    get: (_target, prop) => {
      if (prop === 'then') {
        const p = Promise.resolve(queryResults.shift() ?? []);
        return p.then.bind(p);
      }
      return () => proxy;
    },
  });
  return proxy;
}

jest.mock('@/lib/db/client', () => ({
  db: new Proxy({}, {
    get: (_target, prop) => (..._a: unknown[]) => {
      if (prop === 'insert' || prop === 'update' || prop === 'delete') writes.push(String(prop));
      return makeChain();
    },
  }),
}));

const mockRequireAuth = jest.fn();
jest.mock('@/lib/auth', () => ({
  requireAuth: () => mockRequireAuth(),
  getDisplayAuth: () => mockRequireAuth(),
  requireRole: (auth: { role: Role }, permission: keyof RolePermissions) =>
    PERMISSIONS[auth.role][permission] ? null : NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
}));

jest.mock('@/lib/cache/redis', () => ({ getCached: jest.fn(), invalidateCache: jest.fn() }));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/cache/rateLimit', () => ({ rateLimitGuard: jest.fn().mockResolvedValue(null) }));
jest.mock('@/lib/services/auditLog', () => ({ logActivity: jest.fn() }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));

import { POST } from '../route';
import { PATCH, DELETE } from '../[id]/route';

const CHORE_ID = '11111111-1111-4111-8111-111111111111';
const CHILD_ID = '22222222-2222-4222-8222-222222222222';
const params = { params: Promise.resolve({ id: CHORE_ID }) };

function request(method: string, body?: unknown): NextRequest {
  return new NextRequest(`http://localhost/api/chores${method === 'POST' ? '' : `/${CHORE_ID}`}`, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
}

const newChore = { title: 'Feed the fish', category: 'pets', frequency: 'daily' };
const stored = { id: CHORE_ID, kind: 'chore', nextDueTime: null, title: 'Feed the fish' };

beforeEach(() => {
  queryResults = [];
  writes = [];
});

describe.each<Role>(['child', 'guest'])('a %s', (role) => {
  beforeEach(() => mockRequireAuth.mockResolvedValue({ userId: CHILD_ID, role }));

  it('cannot add a chore', async () => {
    const res = await POST(request('POST', { ...newChore, requiresApproval: false, pointValue: 500 }));
    expect(res.status).toBe(403);
    expect(writes).toEqual([]);
  });

  it('cannot edit a chore', async () => {
    queryResults = [[stored]];
    const res = await PATCH(
      request('PATCH', { requiresApproval: false, pointValue: 500, assignedTo: CHILD_ID }),
      params,
    );
    expect(res.status).toBe(403);
    expect(writes).toEqual([]);
  });

  it('cannot delete a chore', async () => {
    queryResults = [[stored]];
    const res = await DELETE(request('DELETE'), params);
    expect(res.status).toBe(403);
    expect(writes).toEqual([]);
  });
});

describe('a parent', () => {
  beforeEach(() => mockRequireAuth.mockResolvedValue({ userId: 'parent-1', role: 'parent' }));

  it('adds a chore', async () => {
    queryResults = [[{ ...stored, id: 'new' }]];
    await POST(request('POST', newChore));
    expect(writes).toContain('insert');
  });

  it('edits a chore', async () => {
    queryResults = [[stored]];
    await PATCH(request('PATCH', { pointValue: 5 }), params);
    expect(writes).toContain('update');
  });

  it('deletes a chore', async () => {
    queryResults = [[stored]];
    await DELETE(request('DELETE'), params);
    expect(writes).toContain('delete');
  });
});
