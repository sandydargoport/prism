/**
 * @jest-environment jsdom
 */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { InputSection } from '../InputSection';
import { resetTapCompletesTaskSync } from '@/lib/hooks/useTapCompletesTask';
import { resetSharedGet } from '@/lib/utils/sharedGet';
import { writeStored } from '@/lib/hooks/useStoredValue';

/** Settings > Input: Tap a task to complete it (#1705). */
const mockToast = jest.fn();
jest.mock('@/components/ui/use-toast', () => ({ toast: (...a: unknown[]) => mockToast(...a) }));

let settings: Record<string, unknown>;
let patchOk: boolean;
let patches: unknown[];

beforeEach(() => {
  mockToast.mockClear();
  writeStored('prism:tap-completes-task', null);
  resetTapCompletesTaskSync();
  resetSharedGet();
  settings = {};
  patchOk = true;
  patches = [];
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === 'PATCH') {
      patches.push(JSON.parse(init.body as string));
      return { ok: patchOk, status: patchOk ? 200 : 403, json: async () => ({}) };
    }
    return { ok: true, json: async () => (url.includes('lists') ? [] : { settings }) };
  }) as unknown as typeof fetch;
});

async function toggle() {
  await act(async () => { render(<InputSection />); });
  return screen.getByRole('switch', { name: 'Tap a task to complete it' });
}

it('is on by default, and saves off', async () => {
  const s = await toggle();
  expect(s.getAttribute('aria-checked')).toBe('true');
  await act(async () => { fireEvent.click(s); });
  expect(s.getAttribute('aria-checked')).toBe('false');
  expect(patches).toEqual([{ key: 'input.tapCompletesTask', value: false }]);
});

it('shows the household\'s choice when it is already off', async () => {
  settings = { 'input.tapCompletesTask': false };
  expect((await toggle()).getAttribute('aria-checked')).toBe('false');
});

it('puts the switch back when the save is refused', async () => {
  patchOk = false;
  const s = await toggle();
  await act(async () => { fireEvent.click(s); });
  expect(s.getAttribute('aria-checked')).toBe('true');
  expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ description: 'Only a parent can change this.' }));
});
