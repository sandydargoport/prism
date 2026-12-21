/**
 * The WiFi widget's endpoint answers a wall display nobody is signed in to
 * (#1607), with the network name and the QR text a phone joins from, and
 * never the password as a field of its own.
 */
const mockRows: unknown[] = [];
const mockDisplay = jest.fn();
jest.mock('@/lib/auth', () => ({ getDisplayAuth: () => mockDisplay() }));
jest.mock('@/lib/utils/crypto', () => ({
  isEncrypted: (v: string) => v.startsWith('enc:'),
  decrypt: (v: string) => v.slice(4),
}));
jest.mock('@/lib/db/client', () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => mockRows }) }) }) },
}));

import { GET } from '../route';

beforeEach(() => {
  mockRows.length = 0;
  mockDisplay.mockResolvedValue({ userId: 'display' });
});

it('gives a display the name and the QR text, with the password only inside the QR text', async () => {
  mockRows.push({ value: { ssid: 'GuestNet', password: 'enc:pw-example', securityType: 'WPA', hidden: false } });
  const body = await (await GET()).json();
  expect(body).toEqual({ ssid: 'GuestNet', qrString: 'WIFI:T:WPA;S:GuestNet;P:pw-example;H:false;;' });
  expect(body).not.toHaveProperty('password');
});

it('gives nothing without display access', async () => {
  mockDisplay.mockResolvedValue(null);
  mockRows.push({ value: { ssid: 'GuestNet', password: 'pw-example', securityType: 'WPA', hidden: false } });
  expect(await (await GET()).json()).toEqual({ ssid: null, qrString: null });
});

it('gives nothing when no network is set up', async () => {
  expect(await (await GET()).json()).toEqual({ ssid: null, qrString: null });
});
