/**
 * @jest-environment node
 *
 * GET /api/photos: the signed-out screens get what they need to show a photo,
 * without where it was taken or what its file was called.
 */
import { NextRequest } from 'next/server';

let role = 'guest';
const mockLimit = jest.fn();
const row = {
  id: 'p1', width: 4000, height: 3000, usage: 'wallpaper', focalX: 0.5,
  latitude: '10.000000', longitude: '20.000000', placeName: 'Example Bay', placeLookedUp: true,
  originalFilename: 'beach.jpg', externalId: 'remote-1',
};

jest.mock('@/lib/auth', () => ({ getDisplayAuth: async () => ({ userId: 'u', role }), requireAuth: jest.fn() }));
jest.mock('@/lib/cache/redis', () => ({ getCached: (_key: string, run: () => unknown) => run() }));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: jest.fn() }));
jest.mock('@/lib/cache/rateLimit', () => ({ rateLimitGuard: jest.fn() }));
jest.mock('@/lib/services/photo-storage', () => ({ savePhoto: jest.fn() }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));
jest.mock('exifr', () => ({ gps: jest.fn() }));
jest.mock('@/lib/db/client', () => {
  const query = (rows: unknown[]) => {
    const q: Record<string, unknown> = {};
    for (const step of ['from', 'orderBy', 'where', 'offset']) q[step] = () => q;
    q.limit = (n: number) => { mockLimit(n); return q; };
    q.then = (done: (r: unknown[]) => unknown) => Promise.resolve(rows).then(done);
    return q;
  };
  return { db: { select: (cols?: object) => query(cols ? [{ count: 1 }] : [row]) } };
});

import { GET } from '../route';

const list = async (qs = '') =>
  (await (await GET(new NextRequest(`http://localhost/api/photos${qs}`))).json()).photos[0];

describe('GET /api/photos read scope', () => {
  it('gives a signed-out screen the picture and not its origin', async () => {
    role = 'guest';
    expect(await list()).toEqual({ id: 'p1', width: 4000, height: 3000, usage: 'wallpaper', focalX: 0.5 });
  });

  it('gives a signed-in member the whole row', async () => {
    role = 'parent';
    expect(await list()).toEqual(row);
  });

  it('returns at most 200 photos a request', async () => {
    mockLimit.mockClear();
    await list('?limit=100000');
    expect(mockLimit).toHaveBeenCalledWith(200);
  });
});
