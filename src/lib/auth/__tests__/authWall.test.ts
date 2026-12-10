/**
 * The authentication wall's signing and gate logic (#339).
 *
 * The behaviour worth pinning down is the fail-open cases. A wall that locks a
 * household out of its own kitchen display because the database hiccuped is
 * worse than one that stays off, so "cannot tell" has to mean "off" — and a
 * forged trusted-device cookie has to mean "not trusted".
 */
jest.mock('@/lib/db/client', () => ({ db: { select: jest.fn(), insert: jest.fn() } }));
jest.mock('next/headers', () => ({ cookies: jest.fn() }));

import {
  issueTrustedDeviceToken,
  verifyTrustedDeviceToken,
  TRUSTED_DEVICE_COOKIE,
} from '../authWall';

const DEVICE = '0f8fad5b-d9cb-469f-a165-70867728950e';

describe('trusted-device token', () => {
  const ORIGINAL = process.env.SESSION_SECRET;

  beforeEach(() => {
    process.env.SESSION_SECRET = 'test_secret_for_trusted_device_tokens';
  });

  afterAll(() => {
    process.env.SESSION_SECRET = ORIGINAL;
  });

  it('accepts a token it issued', () => {
    expect(verifyTrustedDeviceToken(issueTrustedDeviceToken(DEVICE))).toBe(true);
  });

  it('refuses a made-up token', () => {
    expect(verifyTrustedDeviceToken('v1.deadbeef')).toBe(false);
    expect(verifyTrustedDeviceToken('v1.')).toBe(false);
    expect(verifyTrustedDeviceToken('nonsense')).toBe(false);
    expect(verifyTrustedDeviceToken('')).toBe(false);
    expect(verifyTrustedDeviceToken(undefined)).toBe(false);
  });

  it('refuses a token signed with a different secret', () => {
    const token = issueTrustedDeviceToken(DEVICE);
    process.env.SESSION_SECRET = 'a_completely_different_secret_value';
    expect(verifyTrustedDeviceToken(token)).toBe(false);
  });

  // Rotating the session secret should drop every trusted device, which is the
  // whole point of rotating it.
  it('invalidates existing devices when the secret rotates', () => {
    const before = issueTrustedDeviceToken(DEVICE);
    process.env.SESSION_SECRET = 'rotated_secret_value_after_an_incident';
    expect(verifyTrustedDeviceToken(before)).toBe(false);
    expect(verifyTrustedDeviceToken(issueTrustedDeviceToken(DEVICE))).toBe(true);
  });

  it('does not throw when the payload is not hex', () => {
    expect(() => verifyTrustedDeviceToken('v1.zzzz')).not.toThrow();
    expect(verifyTrustedDeviceToken('v1.zzzz')).toBe(false);
  });

  it('names the cookie consistently', () => {
    expect(TRUSTED_DEVICE_COOKIE).toBe('prism_trusted_device');
  });
});

// #1529: each trusted device has its own id, checked against a list.
describe('the list of trusted devices', () => {
  let stored: unknown;
  const { db } = jest.requireMock('@/lib/db/client') as { db: { select: jest.Mock; insert: jest.Mock } };

  beforeEach(() => {
    process.env.SESSION_SECRET = 'test_secret_for_trusted_device_tokens';
    stored = undefined;
    db.select.mockImplementation(() => ({ from: () => ({ where: async () => (stored === undefined ? [] : [{ value: stored }]) }) }));
    db.insert.mockImplementation(() => ({ values: (row: { value: unknown }) => ({ onConflictDoUpdate: async () => { stored = row.value; } }) }));
  });

  it('removing one trusted device leaves another working', async () => {
    const { addTrustedDevice, removeTrustedDevice, trustedDeviceAllowed } = await import('../authWall');
    const kitchen = issueTrustedDeviceToken(await addTrustedDevice('Linux · Chrome'));
    const hall = issueTrustedDeviceToken(await addTrustedDevice('Android tablet · Chrome'));
    expect(await trustedDeviceAllowed(kitchen)).toBe(true);
    expect(await trustedDeviceAllowed(hall)).toBe(true);

    const hallId = hall.split('.')[1]!;
    expect(await removeTrustedDevice(hallId)).toBe(true);
    expect(await trustedDeviceAllowed(hall)).toBe(false);
    expect(await trustedDeviceAllowed(kitchen)).toBe(true);
  });

  it('refuses a signed id that was never on the list', async () => {
    const { trustedDeviceAllowed } = await import('../authWall');
    expect(await trustedDeviceAllowed(issueTrustedDeviceToken(DEVICE))).toBe(false);
  });

  it('keeps a screen trusted before the list working until its row is removed', async () => {
    const { createHmac } = await import('crypto');
    const v1 = `v1.${createHmac('sha256', process.env.SESSION_SECRET!).update('v1').digest('hex')}`;
    const { listTrustedDevices, removeTrustedDevice, trustedDeviceAllowed, LEGACY_TRUSTED_ID } = await import('../authWall');
    expect(await trustedDeviceAllowed(v1)).toBe(true);
    expect((await listTrustedDevices()).map((d) => d.id)).toEqual([LEGACY_TRUSTED_ID]);
    expect(await removeTrustedDevice(LEGACY_TRUSTED_ID)).toBe(true);
    expect(await trustedDeviceAllowed(v1)).toBe(false);
  });
});
