/**
 * POST /api/displays/pair/claim
 *
 * A parent sets up the screen showing `code` (#1003), from any device: names
 * it, picks its dashboard, and the screen becomes it within a few seconds.
 *
 * REQUEST BODY: { code: string, name: string (1 to 60 characters),
 *                 dashboardId?: string | null (null: the household default),
 *                 trust?: boolean }
 *
 * `trust` also lets the screen stay readable while the sign-in wall is on. It
 * is the same decision as POST /api/auth/trust-device and asks for the same
 * thing: an open Settings PIN gate.
 *
 * Everything is checked before the code is taken, so a refusal does not use
 * it up. A code is taken once; 410 when it has expired or was used.
 */
import { NextRequest, NextResponse } from 'next/server';
import { eq } from 'drizzle-orm';
import { requireAuth, requireRole } from '@/lib/auth';
import { addTrustedDevice } from '@/lib/auth/authWall';
import { cleanDisplayName, DISPLAY_NAME_MAX_LENGTH, isDisplayId } from '@/lib/auth/displayIdentity';
import { requireSettingsPin } from '@/lib/auth/settingsAuth';
import { rateLimitGuard } from '@/lib/cache/rateLimit';
import { db } from '@/lib/db/client';
import { displays, layouts } from '@/lib/db/schema';
import { finishPairing, PairingUnavailable, takeCode } from '@/lib/displays/pairing';
import { cleanPairingCode } from '@/lib/displays/pairingCode';
import { logActivity } from '@/lib/services/auditLog';
import { logError } from '@/lib/utils/logError';

const GONE = 'That code has expired or was already used. Use the code the screen shows now.';

export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  const denied = requireRole(auth, 'canManageUsers');
  if (denied) return denied;
  const limited = await rateLimitGuard(auth.userId, 'display-pair-claim', 20, 60);
  if (limited) return limited;

  const body = await request.json().catch(() => null);
  const code = cleanPairingCode(body?.code);
  if (!code) return NextResponse.json({ error: 'That is not a code a screen shows.' }, { status: 400 });
  const name = cleanDisplayName(body?.name);
  if (!name) {
    return NextResponse.json(
      { error: `Give the screen a name of up to ${DISPLAY_NAME_MAX_LENGTH} characters.` },
      { status: 400 },
    );
  }
  const dashboardId: unknown = body?.dashboardId ?? null;
  if (dashboardId !== null && (typeof dashboardId !== 'string' || !isDisplayId(dashboardId))) {
    return NextResponse.json({ error: 'Not a dashboard' }, { status: 400 });
  }
  const trust = body?.trust === true;
  if (trust) {
    const pinGate = await requireSettingsPin(auth);
    if (pinGate) return pinGate;
  }

  try {
    if (dashboardId) {
      const [found] = await db.select({ id: layouts.id }).from(layouts).where(eq(layouts.id, dashboardId));
      if (!found) return NextResponse.json({ error: 'That dashboard does not exist' }, { status: 400 });
    }

    const pairing = await takeCode(code);
    if (!pairing) return NextResponse.json({ error: GONE }, { status: 410 });

    const [row] = await db.insert(displays).values({ name, dashboardId }).returning();
    const trustedId = trust ? await addTrustedDevice(name) : null;
    await finishPairing(pairing, { displayId: row!.id, trustedId });
    logActivity({
      userId: auth.userId,
      action: 'create',
      entityType: 'display',
      entityId: row!.id,
      summary: `Set up the display "${name}" from another device${trust ? ' and trusted it' : ''}`,
    });
    return NextResponse.json({ display: { id: row!.id, name: row!.name } }, { status: 201 });
  } catch (error) {
    logError('Failed to set up a display from its code:', error);
    const status = error instanceof PairingUnavailable ? 503 : 500;
    return NextResponse.json({ error: 'Failed to set up the screen. Try again with a new code.' }, { status });
  }
}
