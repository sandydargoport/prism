/**
 * The optional authentication wall (#339).
 *
 * Prism serves data to unauthenticated callers by design, which is right for a
 * screen on a kitchen wall and wrong for an instance reachable from anywhere
 * else. `getDisplayAuth()` falls back to a configured display identity when
 * there is no session, and every read endpoint uses it, so on a normally
 * configured instance any device that can reach the port can read the family's
 * calendar, messages, tasks and lists with no credential at all.
 *
 * This module holds the switch and the one exception to it.
 *
 * Default off. Turning it on changes a wall display from "walk up and read it"
 * to "walk up and sign in", which is the wrong default for the device Prism is
 * built for. The households that need it are the ones exposing an instance
 * beyond their own network.
 *
 * The gate itself lives in two places, and both are needed:
 *   - `getDisplayAuth()` stops handing out the implicit identity. This is the
 *     lock. Without it the rest is decoration, because the API keeps answering.
 *   - `proxy.ts` redirects unauthenticated page requests to sign-in, so a
 *     browser gets a sign-in page instead of an empty dashboard.
 */
import { createHmac, randomUUID, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { db } from '@/lib/db/client';
import { settings } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';

/**
 * Marks a device as one that may keep the implicit display identity while the
 * wall is on — the kitchen screen, in practice. Not httpOnly-sensitive in the
 * usual way: it carries no identity of its own, it only says "this browser was
 * trusted by a parent", and the value is signed so it cannot be invented.
 */
export const TRUSTED_DEVICE_COOKIE = 'prism_trusted_device';

/** A wall display is trusted until someone untrusts it. */
export const TRUSTED_DEVICE_MAX_AGE_SECONDS = 60 * 60 * 24 * 365 * 5;

type SecuritySetting = {
  authWall?: { enabled?: boolean };
};

/**
 * Is the wall switched on?
 *
 * Reads the existing `security` settings row rather than adding a key of its
 * own, so it sits with the other security toggles. Absent means off, and any
 * failure reading it also means off: a database blip must not lock a household
 * out of its own kitchen display.
 */
export async function isAuthWallEnabled(): Promise<boolean> {
  try {
    const [row] = await db.select().from(settings).where(eq(settings.key, 'security'));
    const value = row?.value as SecuritySetting | undefined;
    return value?.authWall?.enabled === true;
  } catch {
    return false;
  }
}

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error('SESSION_SECRET is required to sign trusted-device tokens');
  return s;
}

/**
 * Each trusted device has its own id (#1529), kept in the `trustedDevices`
 * settings row with a label, so one screen can be removed without the others.
 * The cookie is `v2.<id>.<mac>`: signed, so an id cannot be invented, and
 * checked against the list, so a removed screen is out at once.
 *
 * Screens trusted before this change hold the old `v1` cookie, one value for
 * every device. They keep working, and show in the list as one row, until a
 * parent removes that row.
 */
export interface TrustedDevice {
  id: string;
  label: string;
  createdAt: string;
}

interface TrustedDevicesSetting {
  devices: TrustedDevice[];
  /** A v1 cookie has been seen since the list began. */
  legacySeen?: boolean;
  /** A parent removed the row for screens trusted before the list. */
  legacyRevoked?: boolean;
}

const TRUSTED_DEVICES_KEY = 'trustedDevices';

/** The id of the row standing for every screen trusted before the list. */
export const LEGACY_TRUSTED_ID = 'before-the-list';

function macOf(payload: string): string {
  return createHmac('sha256', secret()).update(payload).digest('hex');
}

export function issueTrustedDeviceToken(id: string): string {
  const payload = `v2.${id}`;
  return `${payload}.${macOf(payload)}`;
}

function macMatches(given: string, payload: string): boolean {
  let expected: string;
  try {
    expected = macOf(payload);
  } catch {
    return false;
  }
  const a = Buffer.from(given, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/** What a cookie claims, when its signature holds; null otherwise. */
export function readTrustedDeviceToken(token: string | undefined): { id: string } | null {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length === 2 && parts[0] === 'v1' && parts[1]) {
    return macMatches(parts[1], 'v1') ? { id: LEGACY_TRUSTED_ID } : null;
  }
  if (parts.length === 3 && parts[0] === 'v2' && /^[0-9a-f-]{36}$/.test(parts[1]!) && parts[2]) {
    return macMatches(parts[2], `v2.${parts[1]}`) ? { id: parts[1]! } : null;
  }
  return null;
}

/**
 * The signature only, with no database read: for counting sign-in attempts,
 * where a removed screen being counted as known costs nothing. Anything that
 * grants access uses trustedDeviceAllowed.
 */
export function verifyTrustedDeviceToken(token: string | undefined): boolean {
  return readTrustedDeviceToken(token) !== null;
}

async function readTrustedSetting(): Promise<TrustedDevicesSetting> {
  const [row] = await db.select().from(settings).where(eq(settings.key, TRUSTED_DEVICES_KEY));
  const value = row?.value as TrustedDevicesSetting | undefined;
  return { devices: [], ...value };
}

async function writeTrustedSetting(value: TrustedDevicesSetting): Promise<void> {
  await db
    .insert(settings)
    .values({ key: TRUSTED_DEVICES_KEY, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

/** A signed cookie for a device still on the list. Fails closed on a read error. */
export async function trustedDeviceAllowed(token: string | undefined): Promise<boolean> {
  const claim = readTrustedDeviceToken(token);
  if (!claim) return false;
  try {
    const list = await readTrustedSetting();
    if (claim.id === LEGACY_TRUSTED_ID) {
      if (list.legacyRevoked) return false;
      if (!list.legacySeen) await writeTrustedSetting({ ...list, legacySeen: true });
      return true;
    }
    return list.devices.some((d) => d.id === claim.id);
  } catch {
    return false;
  }
}

/** The trusted screens, newest first, with the row for older screens when it applies. */
export async function listTrustedDevices(): Promise<TrustedDevice[]> {
  const list = await readTrustedSetting();
  const rows = [...list.devices].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (list.legacySeen && !list.legacyRevoked) {
    rows.push({ id: LEGACY_TRUSTED_ID, label: 'Screens trusted before this list', createdAt: '' });
  }
  return rows;
}

/** Add a device to the list and return its id. */
export async function addTrustedDevice(label: string): Promise<string> {
  const list = await readTrustedSetting();
  const id = randomUUID();
  await writeTrustedSetting({
    ...list,
    devices: [...list.devices, { id, label, createdAt: new Date().toISOString() }],
  });
  return id;
}

/** Remove one device, or the row for older screens. False when it is not listed. */
export async function removeTrustedDevice(id: string): Promise<boolean> {
  const list = await readTrustedSetting();
  if (id === LEGACY_TRUSTED_ID) {
    if (list.legacyRevoked) return false;
    await writeTrustedSetting({ ...list, legacyRevoked: true });
    return true;
  }
  if (!list.devices.some((d) => d.id === id)) return false;
  await writeTrustedSetting({ ...list, devices: list.devices.filter((d) => d.id !== id) });
  return true;
}

/** Does the current request come from a device a parent marked as trusted? */
export async function isTrustedDevice(): Promise<boolean> {
  try {
    const store = await cookies();
    return trustedDeviceAllowed(store.get(TRUSTED_DEVICE_COOKIE)?.value);
  } catch {
    return false;
  }
}

/**
 * Should this request still be given the implicit display identity?
 *
 * Wall off: yes, which is today's behaviour unchanged.
 * Wall on: only from a trusted device, so the kitchen screen keeps working
 * while everything else has to sign in.
 */
export async function implicitIdentityAllowed(): Promise<boolean> {
  if (!(await isAuthWallEnabled())) return true;
  return isTrustedDevice();
}
