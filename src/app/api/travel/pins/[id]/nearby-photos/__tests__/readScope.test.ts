/**
 * @jest-environment node
 *
 * Photos near a pin: the exact spot of each is for a signed-in member.
 */
import { NextRequest } from 'next/server';

let role = 'guest';
const photo = { id: 'p1', filename: 'f', thumbnailPath: null, takenAt: null, latitude: '10.0', longitude: '20.0', width: 1, height: 1 };
jest.mock('@/lib/auth', () => ({ getDisplayAuth: async () => ({ userId: 'u', role }) }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));
let mockReads = 0;
jest.mock('@/lib/db/client', () => ({
  db: {
    query: { travelPins: { findFirst: async () => ({ latitude: '10.0', longitude: '20.0', photoRadiusKm: '50' }) } },
    // The first read is the pin's stops (none), the second the photos.
    select: () => ({ from: () => ({ where: async () => (mockReads++ === 0 ? [] : [photo]) }) }),
  },
}));

import { GET } from '../route';

const first = async () => {
  mockReads = 0;
  const res = await GET(new NextRequest('http://localhost/api/travel/pins/t1/nearby-photos'), { params: Promise.resolve({ id: 't1' }) });
  return (await res.json()).photos[0];
};

it('leaves the spot out for a signed-out screen', async () => {
  role = 'guest';
  const p = await first();
  expect(p.id).toBe('p1');
  expect(p).not.toHaveProperty('latitude');
  expect(p).not.toHaveProperty('longitude');
});

it('gives it to a signed-in member', async () => {
  role = 'child';
  expect(await first()).toMatchObject({ latitude: 10, longitude: 20 });
});
