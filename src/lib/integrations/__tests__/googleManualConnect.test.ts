/**
 * @jest-environment node
 *
 * stashGoogleTasksTokens must write the exact Redis key the list picker reads
 * (/api/task-sources/google-lists and /finalize): `:task:new` for a new Prism
 * list, `:task:<id>` when pairing an existing one (#1439).
 */
const mockSetEx = jest.fn();
jest.mock('@/lib/cache/getRedisClient', () => ({
  getRedisClient: async () => ({ setEx: (...a: unknown[]) => mockSetEx(...a) }),
}));
jest.mock('@/lib/utils/crypto', () => ({ encrypt: (v: string) => `enc(${v})` }));
jest.mock('@/lib/db/client', () => ({ db: {} }));

import { stashGoogleTasksTokens } from '../googleManualConnect';

const bundle = { userId: 'parent-1', accessToken: 'at', refreshToken: 'rt', expiresIn: 3600 };

beforeEach(() => mockSetEx.mockClear());

it('parks tokens for a new list under the new-connection key', async () => {
  await stashGoogleTasksTokens(bundle);
  expect(mockSetEx.mock.calls[0][0]).toBe('google-tasks-temp:parent-1:task:new');
});

it('parks tokens for an existing Prism list under that list key', async () => {
  await stashGoogleTasksTokens({ ...bundle, taskListId: '22222222-2222-4222-8222-222222222222' });
  expect(mockSetEx.mock.calls[0][0]).toBe('google-tasks-temp:parent-1:task:22222222-2222-4222-8222-222222222222');
  expect(JSON.parse(mockSetEx.mock.calls[0][2])).toEqual(
    expect.objectContaining({ refreshToken: 'enc(rt)', rawAccessToken: 'at' }),
  );
});
