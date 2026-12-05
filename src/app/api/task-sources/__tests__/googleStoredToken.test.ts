/**
 * @jest-environment node
 *
 * POST /api/task-sources/google-stored-token (#1439): open the Google Tasks
 * list picker with the stored token, so a LAN-only install can connect a
 * second list without the browser sign-in or a second paste. Google is mocked;
 * the tokens below are fictional.
 */
import { NextRequest, NextResponse } from 'next/server';

const mockRequireAuth = jest.fn();
const mockRequireRole = jest.fn();
const mockRefresh = jest.fn();
const mockStash = jest.fn();
const mockLogError = jest.fn();
const mockRows = jest.fn();
const mockWhere = jest.fn();

jest.mock('@/lib/auth', () => ({
  requireAuth: (...a: unknown[]) => mockRequireAuth(...a),
  requireRole: (...a: unknown[]) => mockRequireRole(...a),
}));
jest.mock('@/lib/db/client', () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (...a: unknown[]) => {
          mockWhere(...a);
          return { orderBy: () => ({ limit: () => Promise.resolve(mockRows()) }) };
        },
      }),
    }),
  },
}));
jest.mock('@/lib/db/schema', () => ({
  taskSources: {
    userId: 'user_id',
    provider: 'provider',
    refreshToken: 'refresh_token',
    accountEmail: 'account_email',
    updatedAt: 'updated_at',
  },
}));
jest.mock('drizzle-orm', () => ({
  and: (...a: unknown[]) => ({ and: a }),
  eq: (col: unknown, val: unknown) => ({ eq: [col, val] }),
  isNotNull: (col: unknown) => ({ isNotNull: col }),
  desc: (col: unknown) => ({ desc: col }),
}));
jest.mock('@/lib/utils/crypto', () => ({ decrypt: (v: string) => v.replace(/^enc\((.*)\)$/, '$1') }));
jest.mock('@/lib/utils/logError', () => ({ logError: (...a: unknown[]) => mockLogError(...a) }));
jest.mock('@/lib/integrations/googleManualConnect', () => ({
  stashGoogleTasksTokens: (...a: unknown[]) => mockStash(...a),
}));
jest.mock('@/lib/integrations/google-calendar', () => {
  class TokenRevokedError extends Error {}
  return {
    __esModule: true,
    TokenRevokedError,
    refreshAccessToken: (...a: unknown[]) => mockRefresh(...a),
  };
});

import { POST } from '../google-stored-token/route';
import { TokenRevokedError } from '@/lib/integrations/google-calendar';

const TASKS_SCOPE = 'https://www.googleapis.com/auth/tasks';
const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';
const REFRESH = '1//fictional-stored-refresh-token';
const LIST_ID = '22222222-2222-4222-8222-222222222222';

function req(body?: object) {
  return new NextRequest('http://192.168.77.10:3000/api/task-sources/google-stored-token', {
    method: 'POST',
    body: body ? JSON.stringify(body) : undefined,
    headers: { 'Content-Type': 'application/json' },
  });
}

async function readBody(res: Response) {
  const text = await res.text();
  // The stored refresh token never reaches the browser or the log.
  expect(text).not.toContain(REFRESH);
  expect(mockLogError.mock.calls.flat().map(String).join(' ')).not.toContain(REFRESH);
  return JSON.parse(text);
}

beforeEach(() => {
  jest.clearAllMocks();
  mockRequireAuth.mockResolvedValue({ userId: 'parent-1', role: 'parent' });
  mockRequireRole.mockReturnValue(null);
  mockRows.mockReturnValue([{ refreshToken: `enc(${REFRESH})`, accountEmail: 'parent@example.com' }]);
  mockRefresh.mockResolvedValue({
    access_token: 'fictional-access-token',
    expires_in: 3600,
    token_type: 'Bearer',
    scope: `${TASKS_SCOPE} ${CALENDAR_SCOPE}`,
  });
  mockStash.mockResolvedValue(undefined);
});

describe('POST /api/task-sources/google-stored-token', () => {
  it('with a stored token that has the Tasks scope, parks the tokens and returns the picker URL', async () => {
    const res = await POST(req({ taskListId: LIST_ID }));
    expect(res.status).toBe(200);
    expect(await readBody(res)).toEqual({
      usable: true,
      pickerUrl: `/settings?section=integrations&selectGoogleTasksList=true&taskListId=${LIST_ID}#google-tasks`,
    });
    expect(mockRefresh).toHaveBeenCalledWith(REFRESH);
    expect(mockStash).toHaveBeenCalledWith({
      userId: 'parent-1',
      taskListId: LIST_ID,
      accessToken: 'fictional-access-token',
      refreshToken: REFRESH,
      expiresIn: 3600,
      accountEmail: 'parent@example.com',
    });
    // Only the caller's own Google Tasks connections are read.
    expect(JSON.stringify(mockWhere.mock.calls[0])).toContain('"eq":["user_id","parent-1"]');
    expect(JSON.stringify(mockWhere.mock.calls[0])).toContain('"eq":["provider","google_tasks"]');
  });

  it('without a taskListId, opens the new-list picker', async () => {
    const res = await POST(req());
    expect(await readBody(res)).toEqual({
      usable: true,
      pickerUrl: '/settings?section=integrations&selectGoogleTasksList=true&newConnection=true#google-tasks',
    });
    expect(mockStash).toHaveBeenCalledWith(expect.objectContaining({ taskListId: undefined }));
  });

  it('with a token lacking the Tasks scope, says so and parks nothing', async () => {
    mockRefresh.mockResolvedValue({ access_token: 'at', expires_in: 3600, token_type: 'Bearer', scope: CALENDAR_SCOPE });
    const res = await POST(req({ taskListId: LIST_ID }));
    expect(await readBody(res)).toEqual({ usable: false, reason: 'no_tasks_scope' });
    expect(mockStash).not.toHaveBeenCalled();
  });

  it('with no stored Google Tasks token, says so without calling Google', async () => {
    mockRows.mockReturnValue([]);
    const res = await POST(req({ taskListId: LIST_ID }));
    expect(await readBody(res)).toEqual({ usable: false, reason: 'no_stored_token' });
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('with a revoked token, says so and logs only the category', async () => {
    mockRefresh.mockRejectedValue(new TokenRevokedError(`invalid_grant for ${REFRESH}`));
    const res = await POST(req({ taskListId: LIST_ID }));
    expect(await readBody(res)).toEqual({ usable: false, reason: 'token_rejected' });
    expect(mockStash).not.toHaveBeenCalled();
  });

  it('refuses a non-parent before reading any stored token', async () => {
    mockRequireRole.mockReturnValue(NextResponse.json({ error: 'Forbidden' }, { status: 403 }));
    const res = await POST(req({ taskListId: LIST_ID }));
    expect(res.status).toBe(403);
    expect(mockRequireRole).toHaveBeenCalledWith(expect.anything(), 'canManageIntegrations');
    expect(mockWhere).not.toHaveBeenCalled();
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('refuses a signed-out request', async () => {
    mockRequireAuth.mockResolvedValue(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));
    const res = await POST(req({ taskListId: LIST_ID }));
    expect(res.status).toBe(401);
    expect(mockRefresh).not.toHaveBeenCalled();
  });

  it('rejects a taskListId that is not a list id', async () => {
    const res = await POST(req({ taskListId: 'x:y:task:new' }));
    expect(res.status).toBe(400);
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
