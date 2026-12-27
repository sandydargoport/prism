/**
 * @jest-environment node
 *
 * GET /api/calendars/[id] keeps to the same split as the list (#809).
 */
import { NextRequest, NextResponse } from 'next/server';

let role = 'child';
const row = {
  id: 'c1', provider: 'caldav', sourceCalendarId: 'x', dashboardCalendarName: 'Work', displayName: null, color: '#123456',
  enabled: true, lastSynced: null, syncErrors: { lastError: 'refused by server.example.org', needsReauth: true },
  createdAt: new Date('2026-01-01T00:00:00Z'), user: null,
};
jest.mock('@/lib/auth', () => ({
  requireAuth: async () => ({ userId: 'u', role }),
  requireRole: () => (role === 'parent' ? null : NextResponse.json({}, { status: 403 })),
}));
jest.mock('@/lib/db/client', () => ({ db: { query: { calendarSources: { findFirst: async () => row } } } }));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntities: jest.fn() }));
jest.mock('@/lib/services/settingsTombstone', () => ({ addTombstone: jest.fn() }));
jest.mock('@/lib/integrations/google-calendar', () => ({ DISMISSED_GOOGLE_CALENDARS_KEY: 'k' }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));

import { GET } from '../route';

const get = async () => (await GET(new NextRequest('http://localhost/api/calendars/c1'), { params: Promise.resolve({ id: 'c1' }) })).json();

it('gives a child the flags, not the provider id or the error text', async () => {
  role = 'child';
  const cal = await get();
  expect(cal).not.toHaveProperty('sourceCalendarId');
  expect(cal.syncErrors).toEqual({ needsReauth: true });
});

it('gives a parent both', async () => {
  role = 'parent';
  expect(await get()).toMatchObject({ sourceCalendarId: 'x', syncErrors: row.syncErrors });
});
