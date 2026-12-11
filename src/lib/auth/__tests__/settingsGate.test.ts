/**
 * The Settings PIN is kept by the server (#1529): a write that decides who can
 * do what needs the mark `POST /api/auth/verify-pin` sets, unless the gate is
 * open by the same rules the browser uses.
 */
import { NextResponse } from 'next/server';

const redis = new Map<string, string>();
jest.mock('@/lib/cache/getRedisClient', () => ({
  getRedisClient: async () => ({
    get: async (k: string) => redis.get(k) ?? null,
    setEx: async (k: string, _ttl: number, v: string) => { redis.set(k, v); return 'OK'; },
  }),
}));

let mockParentHasPin = true;
jest.mock('@/lib/db/client', () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => (mockParentHasPin ? [{ id: 'p1' }] : []) }) }) }) },
}));
jest.mock('@/lib/db/schema', () => ({ users: {} }));
jest.mock('drizzle-orm', () => ({ and: jest.fn(), eq: jest.fn(), isNotNull: jest.fn() }));

let mockCookie: string | undefined = 'session-token';
jest.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (mockCookie ? { value: mockCookie } : undefined) }),
}));

let mockSessionRole: 'parent' | 'child' = 'parent';
jest.mock('../session', () => ({
  validateSession: async () => ({ ok: true, session: { userId: 'p1', role: mockSessionRole } }),
}));

let mockPinEveryChange = true;
jest.mock('../everydayAuth', () => ({
  pinRequiredForEveryChange: async () => mockPinEveryChange,
}));

import { requireSettingsPin, setSettingsVerified } from '../settingsAuth';

const parent = { userId: 'p1', role: 'parent' as const };

beforeEach(() => {
  redis.clear();
  mockParentHasPin = true;
  mockCookie = 'session-token';
  mockSessionRole = 'parent';
  mockPinEveryChange = true;
});

it('refuses a write with no recent PIN, and lets it through after the PIN is entered', async () => {
  const refused = await requireSettingsPin(parent);
  expect(refused).toBeInstanceOf(NextResponse);
  expect(refused!.status).toBe(403);
  expect((await refused!.json()).settingsPinRequired).toBe(true);

  await setSettingsVerified('session-token');
  expect(await requireSettingsPin(parent)).toBeNull();
});

it('refuses a request with no session at all', async () => {
  mockCookie = undefined;
  expect((await requireSettingsPin(parent))!.status).toBe(403);
});

it('opens when no parent has a PIN yet, as the browser gate does', async () => {
  mockParentHasPin = false;
  expect(await requireSettingsPin(parent)).toBeNull();
});

it('opens for a signed-in parent when "Require the PIN for every change" is off', async () => {
  mockPinEveryChange = false;
  expect(await requireSettingsPin(parent)).toBeNull();
  mockSessionRole = 'child';
  expect((await requireSettingsPin(parent))!.status).toBe(403);
});

it('does not ask an API token, which is a credential of its own', async () => {
  expect(await requireSettingsPin({ ...parent, scopes: ['*'] })).toBeNull();
});
