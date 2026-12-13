/**
 * The three sync-all routes call each source's own sync route on this same
 * server. That call must reach the port the server listens on over loopback,
 * never BASE_URL (the public address) or the request's Host header.
 *
 * @jest-environment node
 */
import { NextRequest } from 'next/server';

jest.mock('@/lib/auth', () => ({
  requireAuth: jest.fn(async () => ({ userId: 'u1', role: 'parent' })),
  requireRole: jest.fn(() => null),
}));
jest.mock('@/lib/services/auditLog', () => ({ logActivity: jest.fn() }));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: jest.fn() }));
jest.mock('@/lib/utils/crypto', () => ({ decrypt: (v: string) => v, encrypt: (v: string) => v }));
jest.mock('@/lib/integrations/shopping', () => ({ getShoppingProvider: () => ({}) }));

const source = {
  id: 'src-1',
  provider: 'microsoft',
  externalListName: 'List',
  accessToken: 'token',
  syncEnabled: true,
  lastSyncAt: null,
};
jest.mock('@/lib/db/client', () => ({
  db: {
    select: () => ({ from: () => ({ where: async () => [source] }) }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  },
}));

const fetchMock = jest.fn(async () =>
  new Response(JSON.stringify({ created: 0, updated: 0, deleted: 0 }), { status: 200 }),
);

const routes: Array<[string, () => Promise<{ POST: (r: NextRequest) => Promise<Response> }>]> = [
  ['task-sources', () => import('@/app/api/task-sources/sync-all/route')],
  ['shopping-list-sources', () => import('@/app/api/shopping-list-sources/sync-all/route')],
  ['wish-item-sources', () => import('@/app/api/wish-item-sources/sync-all/route')],
];

const savedEnv = { ...process.env };
beforeEach(() => {
  fetchMock.mockClear();
  global.fetch = fetchMock as unknown as typeof fetch;
  delete process.env.BASE_URL;
  delete process.env.PORT;
});
afterAll(() => {
  process.env = savedEnv;
});

async function innerUrl(load: () => Promise<{ POST: (r: NextRequest) => Promise<Response> }>, url: string) {
  const { POST } = await load();
  await POST(new NextRequest(url, { method: 'POST', headers: { cookie: 'session=abc' } }));
  expect(fetchMock).toHaveBeenCalledTimes(1);
  return String((fetchMock.mock.calls[0] as unknown[])[0]);
}

describe.each(routes)('%s sync-all', (name, load) => {
  it('calls the port this server listens on, whatever port the request names', async () => {
    process.env.PORT = '3101';
    const url = await innerUrl(load, `http://localhost:6379/api/${name}/sync-all`);
    expect(url).toBe(`http://127.0.0.1:3101/api/${name}/src-1/sync`);
  });

  it('calls the listening port over loopback, not BASE_URL or the Host header', async () => {
    process.env.BASE_URL = 'https://prism.example.test';
    process.env.PORT = '3000';
    const url = await innerUrl(load, `https://prism.example.test/api/${name}/sync-all`);
    expect(url).toBe(`http://127.0.0.1:3000/api/${name}/src-1/sync`);
  });
});
