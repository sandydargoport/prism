/**
 * The parent PIN in front of Settings, kept by the server (#1529).
 *
 * `POST /api/auth/verify-pin` marks the parent's session for ten minutes. The
 * writes that decide who can do what (members and roles, API tokens, trusted
 * screens, the security and display-user settings) check for that mark, so the
 * gate holds whatever sends the request, not only in the browser. Each such
 * write renews the mark, so a parent working in Settings is not cut off
 * mid-task; ten idle minutes close it again.
 *
 * The gate opens on exactly the rules the browser already uses
 * (GET /api/auth/settings-verified): no parent has a PIN yet, or a parent is
 * signed in and "Require the PIN for every change" is off.
 */
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { and, eq, isNotNull } from 'drizzle-orm';
import { getRedisClient } from '@/lib/cache/getRedisClient';
import { db } from '@/lib/db/client';
import { users } from '@/lib/db/schema';
import { validateSession } from './session';
import { pinRequiredForEveryChange } from './everydayAuth';
import type { AuthResult } from './requireAuth';

const SETTINGS_VERIFIED_PREFIX = 'settings_verified:';
export const SETTINGS_VERIFIED_TTL = 10 * 60; // 10 minutes

export async function setSettingsVerified(sessionToken: string): Promise<void> {
  const redis = await getRedisClient();
  if (!redis) return;

  try {
    await redis.setEx(`${SETTINGS_VERIFIED_PREFIX}${sessionToken}`, SETTINGS_VERIFIED_TTL, '1');
  } catch (err) {
    console.error('Failed to set settings verified:', err);
  }
}

export async function isSettingsVerified(sessionToken: string): Promise<boolean> {
  const redis = await getRedisClient();
  if (!redis) return false;

  try {
    const value = await redis.get(`${SETTINGS_VERIFIED_PREFIX}${sessionToken}`);
    return value === '1';
  } catch (err) {
    console.error('Failed to check settings verification:', err);
    return false;
  }
}

/**
 * Whether the settings PIN gate can be satisfied at all.
 *
 * A PIN is optional at setup, so a household can finish the wizard with no
 * parent PIN anywhere. The gate then has no credential to check against and no
 * input can open it, which put the only screen that can set a PIN behind the
 * PIN itself (#481).
 *
 * One household-level bit, deliberately not a per-member list: it says whether
 * settings is defended, never who is undefended. See the note on the
 * unauthenticated branch of /api/family for why that distinction is kept.
 */
export async function anyParentHasPin(): Promise<boolean> {
  const [row] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'parent'), isNotNull(users.pin)))
    .limit(1);

  return !!row;
}

/**
 * Whether Settings is open to the session behind `sessionToken`. Throws when
 * the database cannot be read; callers fail closed.
 */
export async function settingsGateOpen(sessionToken: string | undefined): Promise<boolean> {
  if (!(await anyParentHasPin())) return true;
  if (!sessionToken) return false;
  if (await isSettingsVerified(sessionToken)) return true;
  // With "Require the PIN for every change" off, a parent already signed in
  // on this device opens Settings without a second PIN. Anyone else, or the
  // setting on, still gets the prompt; the setting fails closed.
  const session = await validateSession(sessionToken);
  return session.ok && session.session.role === 'parent' && !(await pinRequiredForEveryChange());
}

/**
 * For a write that decides who can do what: a 403 unless the Settings gate is
 * open for this session, or null to go on. An API token is a credential of its
 * own (only a Full access token reaches these routes) and is not asked.
 */
export async function requireSettingsPin(auth: AuthResult): Promise<NextResponse | null> {
  if (auth.scopes !== undefined) return null;
  const sessionToken = (await cookies()).get('prism_session')?.value;
  let open: boolean;
  try {
    open = await settingsGateOpen(sessionToken);
  } catch {
    open = false;
  }
  if (!open) {
    return NextResponse.json(
      { error: 'Enter a parent PIN in Settings first.', settingsPinRequired: true },
      { status: 403 },
    );
  }
  // Working in Settings keeps it open.
  if (sessionToken && (await isSettingsVerified(sessionToken))) await setSettingsVerified(sessionToken);
  return null;
}
