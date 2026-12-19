/**
 * @jest-environment node
 */
/** Update now (#1584): only a parent can ask for an update; anyone signed in can see how it went. */
import { NextResponse } from 'next/server';

const mockRequireAuth = jest.fn();
const mockRequest = jest.fn();
jest.mock('@/lib/auth', () => ({
  requireAuth: (...a: unknown[]) => mockRequireAuth(...a),
  requireRole: jest.requireActual('@/lib/auth/requireAuth').requireRole,
}));
jest.mock('@/lib/services/selfUpdate', () => ({
  getUpdateMode: async () => 'watcher',
  readUpdateState: async () => ({ state: 'idle' }),
  requestUpdate: (...a: unknown[]) => mockRequest(...a),
}));

import { GET, POST } from '../route';

const parent = { userId: 'p', role: 'parent' };
const child = { userId: 'c', role: 'child' };
beforeEach(() => { jest.clearAllMocks(); mockRequest.mockResolvedValue('requested'); });

describe('/api/admin/update', () => {
  it('GET says how this install updates', async () => {
    mockRequireAuth.mockResolvedValue(child);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ mode: 'watcher', status: { state: 'idle' } });
  });

  it('GET needs a sign-in', async () => {
    mockRequireAuth.mockResolvedValue(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));
    expect((await GET()).status).toBe(401);
  });

  it('a child cannot start an update', async () => {
    mockRequireAuth.mockResolvedValue(child);
    expect((await POST()).status).toBe(403);
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('a parent can, once', async () => {
    mockRequireAuth.mockResolvedValue(parent);
    expect((await POST()).status).toBe(202);
    mockRequest.mockResolvedValue('busy');
    expect((await POST()).status).toBe(409);
  });

  it('an install without the watcher answers 409', async () => {
    mockRequireAuth.mockResolvedValue(parent);
    mockRequest.mockResolvedValue('unavailable');
    expect((await POST()).status).toBe(409);
  });
});
