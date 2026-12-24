/**
 * @jest-environment jsdom
 */
import { reloadFresh } from '../reloadFresh';

const unregister = jest.fn(async () => true);
const drop = jest.fn(async (_key: string) => true);
const reload = jest.fn();
const health = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  reload.mockReset();
  drop.mockImplementation(async () => true);
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistrations: async () => [{ unregister }] } });
  Object.defineProperty(window, 'caches', { configurable: true, value: { keys: async () => ['old-build'], delete: drop } });
  Object.defineProperty(AbortSignal, 'timeout', { configurable: true, value: () => new AbortController().signal });
  global.fetch = health as unknown as typeof fetch;
});

it('drops the saved copy of the app, then reloads', async () => {
  health.mockResolvedValue({ ok: true });
  reload.mockImplementation(() => expect(drop).toHaveBeenCalledWith('old-build'));
  await reloadFresh(reload);
  expect(unregister).toHaveBeenCalledTimes(1);
  expect(reload).toHaveBeenCalledTimes(1);
});

it.each([
  ['does not answer', () => health.mockRejectedValue(new Error('offline'))],
  ['is not healthy', () => health.mockResolvedValue({ ok: false })],
])('keeps the saved copy and still reloads when the server %s', async (_what, arrange) => {
  arrange();
  await reloadFresh(reload);
  expect(unregister).not.toHaveBeenCalled();
  expect(drop).not.toHaveBeenCalled();
  expect(reload).toHaveBeenCalledTimes(1);
});

it('still reloads when the browser will not open its storage', async () => {
  health.mockResolvedValue({ ok: true });
  drop.mockRejectedValue(new Error('denied'));
  await reloadFresh(reload);
  expect(reload).toHaveBeenCalledTimes(1);
});
