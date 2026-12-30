/**
 * @jest-environment jsdom
 */
import { act, render } from '@testing-library/react';
import { writeStored } from '@/lib/hooks/useStoredValue';
import { KeepScreenOn } from '../KeepScreenOn';

/** A screen's Keep the screen on setting (#1712), against a stand-in for the browser's wake lock. */
type Lock = { released: boolean; release: () => Promise<void> };
let locks: Lock[];
const request = jest.fn();
const held = () => locks.filter((l) => !l.released).length;

function newLock(): Lock {
  const lock: Lock = { released: false, release: async () => { lock.released = true; } };
  locks.push(lock);
  return lock;
}
const show = (state: 'visible' | 'hidden') => act(async () => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
});
const set = (value: string | null) => act(async () => writeStored('prism-keep-screen-on', value));
const mount = () => act(async () => { render(<KeepScreenOn />); });

beforeEach(async () => {
  jest.useFakeTimers();
  locks = [];
  request.mockReset().mockImplementation(async () => newLock());
  Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true });
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  await set(null);
});
afterEach(() => { jest.useRealTimers(); });

it('asks for nothing until it is switched on, and lets go when switched off', async () => {
  await mount();
  expect(request).not.toHaveBeenCalled();
  await set('true');
  expect(request).toHaveBeenCalledWith('screen');
  expect(held()).toBe(1);
  await set('false');
  expect(held()).toBe(0);
});

it('asks again when the page comes back into view', async () => {
  await set('true');
  await mount();
  await locks[0]!.release(); // The browser drops it when the page is hidden.
  await show('hidden');
  expect(held()).toBe(0);
  await show('visible');
  expect(held()).toBe(1);
});

it('asks again within a minute after the device refuses or takes it back, and holds only one', async () => {
  request.mockRejectedValueOnce(new Error('low battery'));
  await set('true');
  await mount();
  expect(held()).toBe(0);
  await act(async () => { await jest.advanceTimersByTimeAsync(60_000); });
  expect(held()).toBe(1);
  await act(async () => { await jest.advanceTimersByTimeAsync(180_000); });
  expect(locks).toHaveLength(1);
  await locks[0]!.release();
  await act(async () => { await jest.advanceTimersByTimeAsync(60_000); });
  expect(held()).toBe(1);
});

it('lets go of a lock that arrives after it was switched off', async () => {
  let answer!: (lock: Lock) => void;
  request.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
  await set('true');
  await mount();
  await set('false');
  await act(async () => answer(newLock()));
  expect(held()).toBe(0);
});

it('does nothing on plain http, where the browser has no wake lock', async () => {
  delete (navigator as { wakeLock?: unknown }).wakeLock;
  await set('true');
  await expect(mount()).resolves.not.toThrow();
  expect(request).not.toHaveBeenCalled();
});
