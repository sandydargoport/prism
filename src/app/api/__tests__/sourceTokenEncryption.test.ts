/**
 * @jest-environment node
 *
 * A token sent in the body when a task, shopping-list or wish-item source is
 * created or updated is stored encrypted, the same way the OAuth callbacks
 * store theirs (#1535). Tokens below are fictional.
 */
const mockWrites: Record<string, unknown>[] = [];
let mockSelectResults: unknown[][] = [];

function mockChain(result: () => unknown): unknown {
  const target = function () {};
  const proxy: unknown = new Proxy(target, {
    get(_t, prop) {
      if (prop === 'then') {
        return (res: (v: unknown) => void, rej: (e: unknown) => void) =>
          Promise.resolve(result()).then(res, rej);
      }
      return (...args: unknown[]) => {
        if ((prop === 'values' || prop === 'set') && args[0]) mockWrites.push(args[0] as Record<string, unknown>);
        return proxy;
      };
    },
  });
  return proxy;
}

jest.mock('@/lib/db/client', () => ({
  db: {
    select: () => mockChain(() => mockSelectResults.shift() ?? []),
    insert: () => mockChain(() => [{ id: 'src-1', provider: 'google' }]),
    update: () => mockChain(() => [{ id: 'src-1', provider: 'google' }]),
  },
}));
jest.mock('@/lib/auth', () => ({
  requireAuth: () => Promise.resolve({ userId: 'u1', role: 'parent' }),
  requireRole: () => null,
}));
jest.mock('@/lib/cache/redis', () => ({ getCached: jest.fn() }));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: () => Promise.resolve() }));
jest.mock('@/lib/services/auditLog', () => ({ logActivity: jest.fn() }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));

import { NextRequest } from 'next/server';
import { decrypt } from '@/lib/utils/crypto';
import { POST as postTask } from '../task-sources/route';
import { PATCH as patchTask } from '../task-sources/[id]/route';
import { POST as postShopping } from '../shopping-list-sources/route';
import { POST as postWish } from '../wish-item-sources/route';

const ACCESS = 'fictional-access-token';
const REFRESH = 'fictional-refresh-token';

const req = (method: string, body: Record<string, unknown>) =>
  new NextRequest('http://localhost/api/x', { method, body: JSON.stringify(body) });

const tokens = { accessToken: ACCESS, refreshToken: REFRESH };
const base = { provider: 'google', externalListId: 'ext-1' };

beforeAll(() => {
  process.env.ENCRYPTION_KEY = 'a'.repeat(64);
});

beforeEach(() => {
  mockWrites.length = 0;
  mockSelectResults = [[{ id: 'found' }], []];
});

function expectEncrypted() {
  expect(mockWrites).toHaveLength(1);
  const w = mockWrites[0]!;
  expect(w.accessToken).not.toBe(ACCESS);
  expect(w.refreshToken).not.toBe(REFRESH);
  expect(decrypt(w.accessToken as string)).toBe(ACCESS);
  expect(decrypt(w.refreshToken as string)).toBe(REFRESH);
}

it('POST /api/task-sources encrypts body tokens', async () => {
  const res = await postTask(req('POST', { ...base, taskListId: 'tl', ...tokens }));
  expect(res.status).toBeLessThan(300);
  expectEncrypted();
});

it('PATCH /api/task-sources/[id] encrypts body tokens', async () => {
  const res = await patchTask(req('PATCH', tokens), { params: Promise.resolve({ id: 'src-1' }) });
  expect(res.status).toBeLessThan(300);
  expectEncrypted();
});

it('POST /api/shopping-list-sources encrypts body tokens', async () => {
  const res = await postShopping(req('POST', { ...base, shoppingListId: 'sl', ...tokens }));
  expect(res.status).toBeLessThan(300);
  expectEncrypted();
});

it('POST /api/wish-item-sources encrypts body tokens', async () => {
  const res = await postWish(req('POST', { ...base, memberId: 'm1', ...tokens }));
  expect(res.status).toBeLessThan(300);
  expectEncrypted();
});

it('stores an empty token as null', async () => {
  await postTask(req('POST', { ...base, taskListId: 'tl', accessToken: '' }));
  expect(mockWrites[0]!.accessToken).toBeNull();
});
