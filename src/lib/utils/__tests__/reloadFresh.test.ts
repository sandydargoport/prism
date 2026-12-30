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

it('keeps the saved copy and still reloads when the server is not healthy', async () => {
  health.mockResolvedValue({ ok: false, headers: new Headers({ 'content-type': 'application/json' }) });
  await reloadFresh(reload);
  expect(unregister).not.toHaveBeenCalled();
  expect(drop).not.toHaveBeenCalled();
  expect(reload).toHaveBeenCalledTimes(1);
});

// A reload while the server is down leaves a wall screen on the browser's error page (#1708).
it.each([
  ['does not answer', () => health.mockRejectedValueOnce(new Error('offline'))],
  ['is stopped behind a proxy', () => health.mockResolvedValueOnce({ ok: false, headers: new Headers({ 'content-type': 'text/html' }) })],
])('says it is reconnecting and reloads only once the server is back when it %s', async (_what, arrange) => {
  jest.useFakeTimers();
  try {
    arrange();
    health.mockResolvedValue({ ok: true });
    const done = reloadFresh(reload);
    await jest.advanceTimersByTimeAsync(1_000);
    expect(document.body.textContent).toContain('Reconnecting to Prism');
    expect(reload).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(2_000);
    await done;
    expect(reload).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).not.toContain('Reconnecting to Prism');
  } finally {
    jest.useRealTimers();
  }
});

it('still reloads when the browser will not open its storage', async () => {
  health.mockResolvedValue({ ok: true });
  drop.mockRejectedValue(new Error('denied'));
  await reloadFresh(reload);
  expect(reload).toHaveBeenCalledTimes(1);
});
