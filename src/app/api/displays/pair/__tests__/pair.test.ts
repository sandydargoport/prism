/**
 * Setting up a screen from a phone (#1003): a code works once, for ten
 * minutes, for a parent only, and only the browser that asked for it becomes
 * the screen. Runs against a small in-memory store with a clock, so expiry is
 * the real rule, not a mocked answer.
 */
const store = new Map<string, { value: string; until: number }>();
let now = 0;
const live = (k: string) => {
  const e = store.get(k);
  if (e && e.until <= now) store.delete(k);
  return store.get(k)?.value ?? null;
};
const mockRedis = {
  get: async (k: string) => live(k),
  ttl: async (k: string) => (live(k) === null ? -2 : store.get(k)!.until - now),
  setEx: async (k: string, s: number, value: string) => { store.set(k, { value, until: now + s }); },
  set: async (k: string, value: string, o: { EX: number; NX?: boolean }) => {
    if (o.NX && live(k) !== null) return null;
    store.set(k, { value, until: now + o.EX });
    return 'OK';
  },
  getDel: async (k: string) => { const v = live(k); store.delete(k); return v; },
};
let mockRedisUp = true;
jest.mock('@/lib/cache/getRedisClient', () => ({ getRedisClient: async () => (mockRedisUp ? mockRedis : null) }));
jest.mock('@/lib/cache/rateLimit', () => ({ rateLimitGuard: async () => null }));

let mockJar: Map<string, string>;
jest.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (mockJar.has(name) ? { name, value: mockJar.get(name) } : undefined),
    set: (name: string, value: string, o: { maxAge: number }) => {
      if (o.maxAge === 0) mockJar.delete(name);
      else mockJar.set(name, value);
    },
  }),
}));

const mockRequireAuth = jest.fn();
jest.mock('@/lib/auth', () => ({
  requireAuth: () => mockRequireAuth(),
  requireRole: (auth: { role: string }) => {
    const { NextResponse } = jest.requireActual('next/server');
    return auth.role === 'parent' ? null : NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  },
}));
const mockPinGate = jest.fn();
jest.mock('@/lib/auth/settingsAuth', () => ({ requireSettingsPin: () => mockPinGate() }));
const mockAddTrusted = jest.fn();
jest.mock('@/lib/auth/authWall', () => ({
  TRUSTED_DEVICE_COOKIE: 'prism_trusted_device',
  TRUSTED_DEVICE_MAX_AGE_SECONDS: 1000,
  issueTrustedDeviceToken: (id: string) => `trusted.${id}`,
  addTrustedDevice: (label: string) => mockAddTrusted(label),
}));

const mockInsert = jest.fn();
let mockFoundLayouts: unknown[];
jest.mock('@/lib/db/client', () => ({
  db: {
    select: () => ({ from: () => ({ where: async () => mockFoundLayouts }) }),
    insert: () => ({
      values: (v: { name: string }) => {
        mockInsert(v);
        return { returning: async () => [{ id: '11111111-1111-4111-8111-111111111111', name: v.name }] };
      },
    }),
  },
}));
jest.mock('@/lib/services/auditLog', () => ({ logActivity: jest.fn() }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));

import { NextRequest, NextResponse } from 'next/server';
import { DISPLAY_COOKIE, issueDisplayToken } from '@/lib/auth/displayIdentity';
import { cleanPairingCode } from '@/lib/displays/pairingCode';
import { GET, POST } from '../route';
import { POST as CLAIM } from '../claim/route';

const SCREEN = '11111111-1111-4111-8111-111111111111';
const BOARD = '22222222-2222-4222-8222-222222222222';
const ORIGINAL_SECRET = process.env.SESSION_SECRET;

const ask = () => new NextRequest('http://localhost/api/displays/pair');
const show = async () => (await (await POST(new NextRequest('http://localhost/api/displays/pair', { method: 'POST' }))).json()).code as string;
const status = async () => (await (await GET(ask())).json()).status;
const claim = (body: unknown) =>
  CLAIM(new NextRequest('http://localhost/api/displays/pair/claim', { method: 'POST', body: JSON.stringify(body) }));

beforeEach(() => {
  jest.clearAllMocks();
  process.env.SESSION_SECRET = 'test_secret_for_display_tokens';
  store.clear();
  now = 0;
  mockRedisUp = true;
  mockJar = new Map();
  mockFoundLayouts = [{ id: BOARD }];
  mockRequireAuth.mockResolvedValue({ userId: 'p1', role: 'parent' });
  mockPinGate.mockResolvedValue(null);
  mockAddTrusted.mockResolvedValue('t1');
});
afterAll(() => { process.env.SESSION_SECRET = ORIGINAL_SECRET; });

it('claiming sets the name and dashboard, and the waiting browser becomes that screen', async () => {
  const code = await show();
  expect(await status()).toBe('waiting');
  expect(mockJar.has(DISPLAY_COOKIE)).toBe(false);

  const res = await claim({ code: ` ${code.toLowerCase().slice(0, 3)} ${code.slice(3)}`, name: '  Hall   way ', dashboardId: BOARD });
  expect(res.status).toBe(201);
  expect(mockInsert).toHaveBeenCalledWith({ name: 'Hall way', dashboardId: BOARD });

  expect(await status()).toBe('claimed');
  expect(mockJar.get(DISPLAY_COOKIE)).toBe(issueDisplayToken(SCREEN));
  expect(mockJar.has('prism_trusted_device')).toBe(false);
});

it('a code works once', async () => {
  const code = await show();
  expect((await claim({ code, name: 'Hallway' })).status).toBe(201);
  expect((await claim({ code, name: 'Kitchen' })).status).toBe(410);
  expect(mockInsert).toHaveBeenCalledTimes(1);
});

it('a code lasts ten minutes', async () => {
  const code = await show();
  now = 599;
  expect(await status()).toBe('waiting');
  now = 600;
  expect(await status()).toBe('expired');
  expect((await claim({ code, name: 'Hallway' })).status).toBe(410);
  expect(mockInsert).not.toHaveBeenCalled();
  expect(await show()).not.toBe(code);
});

it('a claim in the last second is still collected', async () => {
  const code = await show();
  now = 599;
  await claim({ code, name: 'Hallway' });
  now = 700;
  expect(await status()).toBe('claimed');
});

it('only a parent can claim, and a refusal does not use the code up', async () => {
  const code = await show();
  mockRequireAuth.mockResolvedValueOnce({ userId: 'c1', role: 'child' });
  expect((await claim({ code, name: 'Hallway' })).status).toBe(403);
  mockRequireAuth.mockResolvedValueOnce(NextResponse.json({ error: 'no' }, { status: 401 }));
  expect((await claim({ code, name: 'Hallway' })).status).toBe(401);
  expect((await claim({ code, name: '  ' })).status).toBe(400);
  mockFoundLayouts = [];
  expect((await claim({ code, name: 'Hallway', dashboardId: BOARD })).status).toBe(400);
  expect(mockInsert).not.toHaveBeenCalled();
  expect((await claim({ code, name: 'Hallway' })).status).toBe(201);
});

it('another browser cannot collect the claim, even knowing the code', async () => {
  const code = await show();
  const wall = mockJar;
  await claim({ code, name: 'Hallway' });
  mockJar = new Map([['prism_pairing', code]]);
  expect(await status()).toBe('expired');
  expect(mockJar.has(DISPLAY_COOKIE)).toBe(false);
  mockJar = wall;
  expect(await status()).toBe('claimed');
});

it('trusting asks for the Settings PIN, and then the screen gets the trusted cookie', async () => {
  const code = await show();
  mockPinGate.mockResolvedValueOnce(NextResponse.json({ settingsPinRequired: true }, { status: 403 }));
  expect((await claim({ code, name: 'Hallway', trust: true })).status).toBe(403);
  expect(mockAddTrusted).not.toHaveBeenCalled();

  expect((await claim({ code, name: 'Hallway', trust: true })).status).toBe(201);
  expect(await status()).toBe('claimed');
  expect(mockJar.get('prism_trusted_device')).toBe('trusted.t1');
});

it('a reload shows the same code, and with no store there is none', async () => {
  const code = await show();
  expect(await show()).toBe(code);
  mockRedisUp = false;
  expect((await GET(ask())).status).toBe(503);
});

it('reads a code as typed, and nothing else', () => {
  expect(cleanPairingCode('abc-def')).toBe('ABCDEF');
  expect(cleanPairingCode('ABCDE')).toBeNull();
  expect(cleanPairingCode('ABCDE0')).toBeNull();
  expect(cleanPairingCode(null)).toBeNull();
});
