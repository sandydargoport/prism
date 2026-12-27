/**
 * @jest-environment node
 *
 * Who may change what: the caller comes from the session, never from the body
 * or the address, and a child changes only what is theirs.
 */
import { NextRequest, NextResponse } from 'next/server';

type Caller = { userId: string; role: 'parent' | 'child' | 'guest' };
let mockCaller: Caller | null = null;
let mockEveryday: unknown = null;
let mockRows: unknown[] = [];
const mockWrite = jest.fn();
const mockDelete = jest.fn();
const mockLookup = jest.fn();

jest.mock('@/lib/auth', () => {
  const { PERMISSIONS } = jest.requireActual('@/types/user');
  const { NextResponse: Res } = jest.requireActual('next/server');
  return {
    requireAuth: async () => mockCaller ?? Res.json({}, { status: 401 }),
    getDisplayAuth: async () => mockCaller,
    requireRole: (a: Caller, p: string) => (PERMISSIONS[a.role][p] ? null : Res.json({}, { status: 403 })),
  };
});
jest.mock('@/lib/auth/everydayAuth', () => ({ requireEverydayAuth: async () => mockEveryday, logWallChange: jest.fn() }));
jest.mock('@/lib/db/client', () => {
  const query = () => {
    const q: Record<string, unknown> = {};
    for (const step of ['from', 'leftJoin', 'innerJoin', 'where', 'orderBy', 'limit']) q[step] = () => q;
    q.then = (ok: (r: unknown[]) => unknown, no: (e: unknown) => unknown) => Promise.resolve(mockRows).then(ok, no);
    return q;
  };
  const written = (v: unknown) => {
    mockWrite(v);
    const done = Promise.resolve(mockRows) as Promise<unknown[]> & { where?: unknown; returning?: unknown };
    done.where = () => done;
    done.returning = async () => mockRows;
    return done;
  };
  const first = { findFirst: async () => mockRows[0] };
  return {
    db: {
      select: query,
      update: () => ({ set: written }),
      insert: () => ({ values: written }),
      delete: () => { mockDelete(); return { where: async () => [] }; },
      query: { photos: first, photoSources: first, settings: { findFirst: async () => null }, shoppingLists: first },
    },
  };
});
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: jest.fn() }));
jest.mock('@/lib/cache/rateLimit', () => ({ rateLimitGuard: async () => null }));
jest.mock('@/lib/services/auditLog', () => ({ logActivity: jest.fn() }));
jest.mock('@/lib/services/photo-storage', () => ({ deletePhoto: jest.fn() }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));
jest.mock('@/lib/integrations/onedrive', () => ({ listFolders: async () => [], refreshAccessToken: jest.fn() }));
jest.mock('@/lib/utils/crypto', () => ({ decrypt: (v: string) => v, encrypt: (v: string) => v }));
jest.mock('@/lib/integrations/product-lookup', () => ({ lookupBarcode: (...a: unknown[]) => mockLookup(...a) }));
jest.mock('@/lib/integrations/tasks/providerAuth', () => ({ resolveTaskProviderAuth: jest.fn() }));
jest.mock('@/lib/householdTimezone', () => ({ getHouseholdTimezone: async () => 'America/Chicago' }));

import { DELETE as deletePhotoRoute } from '../photos/[id]/route';
import { POST as bulkDelete } from '../photos/bulk-delete/route';
import { GET as folders } from '../photo-sources/[id]/folders/route';
import { PATCH as patchTask, DELETE as deleteTask } from '../tasks/[id]/route';
import { POST as postMessage } from '../messages/route';
import { GET as wishes } from '../wish-items/route';
import { PATCH as patchWish } from '../wish-items/[id]/route';
import { POST as claim } from '../wish-items/[id]/claim/route';
import { POST as scan } from '../shopping/scan/route';

const child: Caller = { userId: 'child-1', role: 'child' };
const parent: Caller = { userId: 'parent-1', role: 'parent' };
const req = (method: string, body?: unknown, path = '') =>
  new NextRequest(`http://localhost/api/x${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) });
const at = { params: Promise.resolve({ id: 'x1' }) };

beforeEach(() => {
  jest.clearAllMocks();
  mockCaller = child;
  mockRows = [];
});

describe('photos', () => {
  beforeEach(() => { mockRows = [{ id: 'x1', filename: 'f', thumbnailPath: null, externalId: null }]; });

  it.each([
    ['one photo', () => deletePhotoRoute(req('DELETE'), at)],
    ['many photos', () => bulkDelete(req('POST', { ids: ['x1'] }))],
  ])('only a parent deletes %s', async (_name, run) => {
    expect((await run()).status).toBe(403);
    expect(mockDelete).not.toHaveBeenCalled();
    mockCaller = parent;
    expect((await run()).status).toBe(200);
    expect(mockDelete).toHaveBeenCalled();
  });

  it('only a parent lists the folders of a connected account', async () => {
    mockRows = [{ id: 'x1', type: 'onedrive', accessToken: 'a', refreshToken: 'r', tokenExpiresAt: null }];
    expect((await folders(req('GET'), at)).status).toBe(403);
    mockCaller = parent;
    expect((await folders(req('GET'), at)).status).toBe(200);
  });
});

describe('tasks', () => {
  it('a child cannot take over a task that is not theirs', async () => {
    mockRows = [{ id: 'x1', createdBy: 'parent-1', assignedTo: 'parent-1', completed: false }];
    expect((await patchTask(((mockEveryday = child), req('PATCH', { assignedTo: 'child-1' })), at)).status).toBe(403);
    expect(mockWrite).not.toHaveBeenCalled();
  });

  it('a child ticks a task given to them, as themselves', async () => {
    mockRows = [{ id: 'x1', title: 'T', createdBy: 'parent-1', assignedTo: 'child-1', completed: true, createdAt: new Date(0), updatedAt: new Date(0) }];
    mockEveryday = child;
    expect((await patchTask(req('PATCH', { completed: true, completedBy: 'parent-1' }), at)).status).toBe(200);
    expect(mockWrite).toHaveBeenCalledWith(expect.objectContaining({ completed: true, completedBy: 'child-1' }));
  });

  it('a child deletes a task they added, not one given to them', async () => {
    mockRows = [{ id: 'x1', title: 'T', createdBy: 'parent-1', assignedTo: 'child-1' }];
    expect((await deleteTask(req('DELETE'), at)).status).toBe(403);
    mockRows = [{ id: 'x1', title: 'T', createdBy: 'child-1', assignedTo: null }];
    expect((await deleteTask(req('DELETE'), at)).status).toBe(200);
  });
});

describe('messages', () => {
  beforeEach(() => { mockRows = [{ id: 'm1', message: 'Hi', authorId: 'x', createdAt: new Date(0) }]; });

  it('a child posts as themselves whatever the body says', async () => {
    await postMessage(req('POST', { message: 'Hi', authorId: 'parent-1' }));
    expect(mockWrite).toHaveBeenCalledWith(expect.objectContaining({ authorId: 'child-1' }));
  });

  it('a parent may post for someone else', async () => {
    mockCaller = parent;
    await postMessage(req('POST', { message: 'Hi', authorId: 'child-1' }));
    expect(mockWrite).toHaveBeenCalledWith(expect.objectContaining({ authorId: 'child-1' }));
  });
});

describe('wish lists', () => {
  const wish = {
    id: 'x1', memberId: 'child-1', name: 'Kite', url: null, notes: null, sortOrder: 0, claimed: true,
    claimedAt: new Date(0), claimedBy: 'parent-1', claimedById: 'parent-1', claimedByName: 'Alex', claimedByColor: '#000000',
    addedById: null, addedByName: null, addedByColor: null, createdAt: new Date(0), updatedAt: new Date(0),
  };
  const seen = async (path = '') => (await (await wishes(req('GET', undefined, path))).json()).items;
  beforeEach(() => { mockRows = [wish]; });

  it('keeps a claim from the owner and from a signed-out screen', async () => {
    expect((await seen('?viewerId=someone-else'))[0]).toMatchObject({ claimed: false, claimedBy: null });
    mockCaller = { userId: 'display', role: 'guest' };
    expect((await seen())[0]).toMatchObject({ claimed: false, claimedBy: null });
    mockCaller = parent;
    expect((await seen())[0]).toMatchObject({ claimed: true, claimedBy: { id: 'parent-1' } });
  });

  it('answers nobody with nothing', async () => {
    mockCaller = null;
    expect(await seen()).toEqual([]);
  });

  it('does not tell the owner when they edit the wish', async () => {
    expect((await (await patchWish(req('PATCH', { name: 'Red kite' }), at)).json()).claimed).toBe(false);
  });

  it('records a claim as the signed-in member', async () => {
    mockCaller = parent;
    mockRows = [{ ...wish, claimed: false, claimedBy: null }];
    expect((await claim(req('POST', { claimedBy: 'child-1' }), at)).status).toBe(200);
    expect(mockWrite).toHaveBeenCalledWith(expect.objectContaining({ claimedBy: 'parent-1' }));
  });
});

describe('barcode scan', () => {
  it('follows the rule for adding by hand', async () => {
    mockCaller = { userId: 'display', role: 'guest' };
    mockEveryday = NextResponse.json({}, { status: 401 });
    expect((await scan(req('POST', { barcode: '123' }))).status).toBe(401);
    expect(mockLookup).not.toHaveBeenCalled();

    mockEveryday = { ...mockCaller, wall: true };
    mockLookup.mockResolvedValue(null);
    expect(await (await scan(req('POST', { barcode: '123' }))).json()).toMatchObject({ found: false });
  });
});
