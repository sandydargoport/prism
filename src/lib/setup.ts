import { db } from '@/lib/db/client';
import { settings, users } from '@/lib/db/schema';
import { eq, sql } from 'drizzle-orm';
import { NextResponse } from 'next/server';

/**
 * The database could not be read, so nobody knows whether setup is finished.
 * Callers must not treat that as "not finished": that answer opens the setup
 * window, which lets anyone add a member or change a setting with no sign-in.
 */
export class SetupStateUnknownError extends Error {
  constructor(cause: unknown) {
    super(`Could not read the setup state: ${cause instanceof Error ? cause.message : String(cause)}`);
    this.name = 'SetupStateUnknownError';
  }
}

/** The answer when the setup state cannot be read (#1529). */
export function setupStateUnknown(): NextResponse {
  return NextResponse.json(
    { error: 'Prism cannot read its database right now. Try again shortly.' },
    { status: 503 },
  );
}

/**
 * Whether the setup window is still open: true before setup is finished,
 * false after, and a 503 response when the database cannot be read.
 */
export async function setupWindowOpen(): Promise<boolean | NextResponse> {
  try {
    return !(await isSetupComplete());
  } catch {
    return setupStateUnknown();
  }
}

/**
 * Whether first-run setup is truly finished.
 *
 * "Complete" requires BOTH the `setupComplete` marker AND at least one family
 * member. A marker with zero users is not a usable install: login has nobody
 * to show (the PIN pad only appears after selecting a member), so the family
 * would be locked out with no way back into the wizard. Treating that state as
 * *incomplete* keeps the setup bootstrap window open (unauthenticated member
 * creation) and routes the app back to /setup, so a stuck instance can recover
 * itself instead of needing database access.
 *
 * This is the single source of truth — the per-route helpers that used to
 * inline `SELECT ... WHERE key='setupComplete'` now all defer here.
 *
 * Throws SetupStateUnknownError when the database cannot be read (#1529).
 */
export async function isSetupComplete(): Promise<boolean> {
  try {
    const [marker] = await db
      .select({ key: settings.key })
      .from(settings)
      .where(eq(settings.key, 'setupComplete'));
    if (!marker) return false;

    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users);
    return (rows[0]?.count ?? 0) > 0;
  } catch (error) {
    throw new SetupStateUnknownError(error);
  }
}
