/**
 * GET /api/auth/failed-pins lists members with more than ten wrong PINs today
 * (#1523), for the line under their PIN in Settings > Security.
 */
import { NextResponse } from 'next/server';

const mockWithAuthOptions: unknown[] = [];
jest.mock('@/lib/api/withAuth', () => ({
  withAuth: (handler: () => Promise<unknown>, options: unknown) => {
    mockWithAuthOptions.push(options);
    return handler();
  },
}));
jest.mock('@/lib/db/client', () => ({
  db: { select: () => ({ from: () => Promise.resolve([{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }]) }) },
}));
jest.mock('@/lib/db/schema', () => ({ users: { id: 'id' } }));
jest.mock('@/lib/auth/session', () => ({
  failedPinsToday: async () => ({ m1: 11, m2: 10 }),
}));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));

import { GET } from '../route';

it('lists only members past ten wrong PINs today, for parents only', async () => {
  const res = (await GET()) as NextResponse;
  expect(await res.json()).toEqual({ counts: { m1: 11 }, threshold: 10 });
  expect(mockWithAuthOptions).toEqual([{ permission: 'canModifySettings' }]);
});
