/**
 * When the database cannot be read, nobody knows whether setup is finished
 * (#1529). The setup routes answer 503 instead of opening the setup window,
 * which lets a caller with no sign-in add a member.
 */
import { NextRequest, NextResponse } from 'next/server';

jest.mock('@/lib/db/client', () => ({
  db: {
    select: () => ({ from: () => ({ where: () => Promise.reject(new Error('ECONNREFUSED')) }) }),
  },
}));
jest.mock('@/lib/auth', () => ({
  requireAuth: async () => NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
  requireRole: () => null,
  optionalAuth: async () => null,
}));

import { isSetupComplete, SetupStateUnknownError } from '@/lib/setup';
import { GET as setupStatus } from '../status/route';
import { POST as addMember } from '../../family/route';

it('isSetupComplete throws when the database cannot be read', async () => {
  await expect(isSetupComplete()).rejects.toBeInstanceOf(SetupStateUnknownError);
});

it('GET /api/setup/status answers 503, not "incomplete"', async () => {
  const res = await setupStatus();
  expect(res.status).toBe(503);
  expect(await res.json()).not.toHaveProperty('complete');
});

it('POST /api/family with no sign-in answers 503, not the setup window', async () => {
  const res = await addMember(new NextRequest('http://localhost/api/family', {
    method: 'POST',
    body: JSON.stringify({ name: 'New', role: 'parent', color: '#3B82F6', pin: '1234' }),
    headers: { 'content-type': 'application/json' },
  }));
  expect(res.status).toBe(503);
});
