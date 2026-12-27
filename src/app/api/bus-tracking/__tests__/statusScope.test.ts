/**
 * @jest-environment node
 *
 * GET /api/bus-tracking/status answers a signed-in person or one of this
 * install's screens, like the live bus (#1222).
 */
let caller: unknown = null;
jest.mock('@/lib/auth', () => ({ getDisplayAuth: async () => ({ userId: 'd', role: 'guest' }) }));
jest.mock('@/lib/auth/everydayAuth', () => ({ screenOrPerson: async () => caller }));
jest.mock('@/lib/db/client', () => ({ db: {} }));
jest.mock('@/lib/cache/redis', () => ({ getCached: async () => ({ routes: [{ id: 'r1' }], connected: true }) }));
jest.mock('@/lib/cache/getRedisClient', () => ({ getRedisClient: async () => null }));
jest.mock('@/lib/services/bus-arrival-predictor', () => ({ predictArrival: jest.fn() }));
const mockSync = jest.fn().mockResolvedValue({ skippedReasons: [] });
jest.mock('@/lib/services/bus-tracking-sync', () => ({ isGmailConnected: jest.fn(), syncBusEmails: () => mockSync() }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));

import { GET } from '../status/route';

const settle = () => new Promise((r) => setImmediate(r));

it('gives an unnamed browser nothing and starts no sync', async () => {
  caller = null;
  expect(await (await GET()).json()).toEqual({ routes: [], connected: false });
  await settle();
  expect(mockSync).not.toHaveBeenCalled();
});

it('answers one of the screens', async () => {
  caller = { userId: 'd', role: 'guest' };
  expect((await (await GET()).json()).routes).toHaveLength(1);
  await settle();
  expect(mockSync).toHaveBeenCalled();
});
