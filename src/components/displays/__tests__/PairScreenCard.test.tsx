/**
 * @jest-environment jsdom
 */
/**
 * Who sees the set-up card (#1003): an unnamed device with nobody signed in,
 * until it is told it is not a wall screen. Every other browser asks for no
 * code at all. An expired code stops asking and offers another.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';

let mockAuth: { activeUser: unknown; sessionChecked: boolean };
jest.mock('@/components/providers', () => ({ useAuth: () => mockAuth }));
let mockPhone = false;
jest.mock('@/lib/hooks/useIsMobile', () => ({ useIsMobile: () => mockPhone }));

import { setCalmIdle } from '@/components/screensaver/calmMode';
import { writeStored } from '@/lib/hooks/useStoredValue';
import { NOT_A_SCREEN_KEY, PairScreenCard } from '../PairScreenCard';

const mockFetch = jest.fn();
const calls = (method: string) => mockFetch.mock.calls.filter(([, init]) => (init?.method ?? 'GET') === method).length;
let status: string;

beforeEach(() => {
  jest.useFakeTimers();
  mockAuth = { activeUser: null, sessionChecked: true };
  mockPhone = false;
  status = 'waiting';
  document.cookie = 'prism_display_named=; max-age=0';
  writeStored(NOT_A_SCREEN_KEY, null);
  mockFetch.mockReset().mockImplementation(async (_url: string, init?: RequestInit) => ({
    ok: true,
    json: async () => (init?.method === 'POST' ? { code: 'ABCDEF', expiresIn: 600 } : { status }),
  }));
  global.fetch = mockFetch as unknown as typeof fetch;
});
afterEach(() => jest.useRealTimers());

const show = async () => { await act(async () => { render(<PairScreenCard />); }); };
const card = () => screen.queryByRole('region', { name: 'Set up this screen' });

it('shows the code on an unnamed device with nobody signed in', async () => {
  await show();
  expect(card()?.textContent).toContain('ABC DEF');
});

it.each([
  ['someone is signed in', () => { mockAuth.activeUser = { id: 'a' }; }],
  ['the session is not checked yet', () => { mockAuth.sessionChecked = false; }],
  ['it is a phone', () => { mockPhone = true; }],
  ['it is already a named screen', () => { document.cookie = 'prism_display_named=1'; }],
  ['it was put away', () => { writeStored(NOT_A_SCREEN_KEY, '1'); }],
])('asks for no code when %s', async (_why, given) => {
  given();
  await show();
  expect(card()).toBeNull();
  expect(mockFetch).not.toHaveBeenCalled();
});

it('Not a wall screen puts it away for good', async () => {
  await show();
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Not a wall screen' })); });
  expect(card()).toBeNull();
  expect(localStorage.getItem(NOT_A_SCREEN_KEY)).toBe('1');
});

it('an expired code stops asking until a new one is wanted', async () => {
  await show();
  status = 'expired';
  await act(async () => { await jest.advanceTimersByTimeAsync(6000); });
  const asked = calls('GET');
  await act(async () => { await jest.advanceTimersByTimeAsync(60_000); });
  expect(calls('GET')).toBe(asked);
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Show a new code' })); });
  expect(card()?.textContent).toContain('ABC DEF');
});

it('on the idle screen a live code stays up and an expired one leaves', async () => {
  await show();
  try {
    await act(async () => { setCalmIdle(true); });
    expect(card()?.textContent).toContain('ABC DEF');
    status = 'expired';
    await act(async () => { await jest.advanceTimersByTimeAsync(6000); });
    expect(card()).toBeNull();
  } finally {
    await act(async () => { setCalmIdle(false); });
  }
  expect(card()).not.toBeNull();
});
