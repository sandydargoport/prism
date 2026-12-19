/**
 * @jest-environment node
 *
 * List routes build their cache keys from checked filter values only (#1535).
 * A filter that is not valid answers 400 and never reaches the cache, and a
 * valid one reaches it in its checked form.
 */
const mockGetCached = jest.fn();

jest.mock('@/lib/cache/redis', () => ({
  getCached: (key: string, fn: unknown, ttl: unknown) => mockGetCached(key, fn, ttl),
  invalidateCache: jest.fn(),
}));
jest.mock('@/lib/auth', () => {
  const who = { userId: '00000000-0000-4000-8000-000000000001', role: 'parent' };
  return {
    requireAuth: () => Promise.resolve(who),
    optionalAuth: () => Promise.resolve(who),
    getDisplayAuth: () => Promise.resolve(who),
    requireRole: () => null,
    withAuth: jest.fn(),
  };
});
jest.mock('@/lib/db/client', () => ({ db: {} }));
jest.mock('@/lib/utils/logError', () => ({ logError: jest.fn() }));
jest.mock('@/lib/services/auditLog', () => ({ logActivity: jest.fn() }));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: jest.fn() }));
jest.mock('@/lib/householdTimezone', () => ({ getHouseholdTimezone: () => Promise.resolve('UTC') }));

import { NextRequest } from 'next/server';
import { GET as tasks } from '../tasks/route';
import { GET as messages } from '../messages/route';
import { GET as events } from '../events/route';
import { GET as meals } from '../meals/route';
import { GET as family } from '../family/route';
import { GET as taskSources } from '../task-sources/route';
import { GET as shoppingSources } from '../shopping-list-sources/route';
import { GET as wishSources } from '../wish-item-sources/route';

const ID = '00000000-0000-4000-8000-0000000000aa';
const RANGE = 'startDate=2026-12-01T00:00:00Z&endDate=2026-12-31T00:00:00Z';

type Handler = (req: NextRequest) => Promise<Response>;
const call = (h: Handler, path: string) => h(new NextRequest(`http://localhost${path}`));

beforeEach(() => {
  mockGetCached.mockReset();
  mockGetCached.mockResolvedValue({ tasks: [], messages: [], events: [], meals: [], total: 0 });
});

describe.each<[string, Handler, string]>([
  ['tasks userId', tasks, '/api/tasks?userId=not-an-id'],
  ['tasks sort', tasks, '/api/tasks?sort=random-1'],
  ['tasks order', tasks, '/api/tasks?order=sideways'],
  ['tasks priority', tasks, '/api/tasks?priority=urgent'],
  ['tasks completed', tasks, '/api/tasks?completed=maybe'],
  ['messages authorId', messages, '/api/messages?authorId=x'],
  ['messages pinned', messages, '/api/messages?pinned=yes'],
  ['events calendarId', events, `/api/events?${RANGE}&calendarId=abc`],
  ['events allDay', events, `/api/events?${RANGE}&allDay=1`],
  ['meals weekOf', meals, '/api/meals?weekOf=soon'],
  ['meals from', meals, '/api/meals?from=2026-13-40&to=2026-12-31'],
  ['family role', family, '/api/family?role=admin'],
  ['task-sources userId', taskSources, '/api/task-sources?userId=u'],
  ['shopping-list-sources userId', shoppingSources, '/api/shopping-list-sources?userId=u'],
  ['wish-item-sources userId', wishSources, '/api/wish-item-sources?userId=u'],
])('%s', (_name, handler, path) => {
  it('refuses a value that is not valid, before the cache', async () => {
    const res = await call(handler, path);
    expect(res.status).toBe(400);
    expect(mockGetCached).not.toHaveBeenCalled();
  });
});

describe('a valid filter reaches the key in its checked form', () => {
  it('tasks: numbers are parsed, words are from the list', async () => {
    await call(tasks, `/api/tasks?userId=${ID.toUpperCase()}&limit=7abc&offset=-5&sort=title&order=desc`);
    const key = mockGetCached.mock.calls[0][0] as string;
    expect(key).toContain(ID);
    expect(key).toContain(':title:desc:7:0');
    expect(key).not.toContain('abc');
  });

  it('messages: limit and offset are clamped numbers', async () => {
    await call(messages, '/api/messages?limit=junk&offset=junk');
    const key = mockGetCached.mock.calls[0][0] as string;
    expect(key.endsWith(':20:0')).toBe(true);
  });
});
