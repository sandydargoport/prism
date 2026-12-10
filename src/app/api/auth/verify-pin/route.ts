import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { db } from '@/lib/db/client';
import { users } from '@/lib/db/schema';
import { memberOrder } from '@/lib/db/memberOrder';
import { eq } from 'drizzle-orm';
import bcrypt from 'bcryptjs';
import { loginCaller, attemptStoreDown, logFailedPin } from '@/lib/auth/loginCaller';
import { createSession, validateSession, isLoginLockedOut, reserveLoginAttempt, recordFailedLogin, clearLoginAttempts } from '@/lib/auth/session';
import { setSettingsVerified } from '@/lib/auth/settingsAuth';
import { logActivity } from '@/lib/services/auditLog';
import { logError } from '@/lib/utils/logError';

// Determine whether this specific request arrived over HTTPS.
// Avoid using APP_URL/NODE_ENV here because users may access the same app
// via either HTTP (LAN) or HTTPS (reverse proxy/tunnel).
function requestIsSecure(req: NextRequest): boolean {
  const proto = req.headers.get('x-forwarded-proto');
  if (proto) return proto === 'https';
  return req.url.startsWith('https://');
}

export async function POST(request: NextRequest) {
  const caller = loginCaller(request);
  try {
    const body = await request.json();
    const { userId, memberIndex, pin } = body;

    if ((!userId && typeof memberIndex !== 'number') || !pin) {
      return NextResponse.json(
        { error: 'userId or memberIndex, and pin are required' },
        { status: 400 }
      );
    }

    // Resolve user — either by UUID (authenticated) or ordinal index (unauthenticated kiosk)
    let user: { id: string; name: string; role: string; color: string; avatarUrl: string | null; pin: string | null } | undefined;

    if (userId) {
      const lockoutStatus = await isLoginLockedOut(userId, caller);
      if (lockoutStatus.unavailable) return attemptStoreDown();
      if (lockoutStatus.lockedOut) {
        return NextResponse.json(
          { error: 'Too many failed attempts. Please try again later.', lockedOut: true, retryAfter: lockoutStatus.retryAfter },
          { status: 403 }
        );
      }
      [user] = await db
        .select({ id: users.id, name: users.name, role: users.role, color: users.color, avatarUrl: users.avatarUrl, pin: users.pin })
        .from(users)
        .where(eq(users.id, userId));
    } else {
      const index = Math.floor(memberIndex as number);
      const allUsers = await db
        .select({ id: users.id, name: users.name, role: users.role, color: users.color, avatarUrl: users.avatarUrl, pin: users.pin })
        .from(users)
        .orderBy(...memberOrder);
      user = allUsers[index];
      if (user) {
        const lockoutStatus = await isLoginLockedOut(user.id, caller);
        if (lockoutStatus.unavailable) return attemptStoreDown();
        if (lockoutStatus.lockedOut) {
          return NextResponse.json(
            { error: 'Too many failed attempts. Please try again later.', lockedOut: true, retryAfter: lockoutStatus.retryAfter },
            { status: 403 }
          );
        }
      }
    }

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (user.role !== 'parent') {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (!user.pin) {
      // `pinRequired` is what turns this into wording a person can act on
      // (pinErrorMessage), and it matches what /api/auth/login already returns
      // for the same case. The fact is the member's own, and the login pad
      // already discloses it one member at a time.
      return NextResponse.json(
        { error: 'No PIN set for this user', pinRequired: true },
        { status: 400 }
      );
    }

    // Count the attempt before the slow compare, so parallel guesses cannot
    // all slip past the lockout check (#809).
    const reservation = await reserveLoginAttempt(user.id, caller);
    if (!reservation.allowed && 'unavailable' in reservation) return attemptStoreDown();
    if (!reservation.allowed) {
      return NextResponse.json(
        { error: 'Too many failed attempts. Please try again later.', lockedOut: true, retryAfter: reservation.retryAfter },
        { status: 403 }
      );
    }

    const isValidPin = await bcrypt.compare(pin, user.pin);

    if (!isValidPin) {
      const { remainingAttempts } = await recordFailedLogin(user.id, reservation.count, caller);
      logFailedPin(user, caller, 'parent PIN check');
      return NextResponse.json(
        { error: 'Invalid PIN', remainingAttempts },
        { status: 401 }
      );
    }

    // Clear failed attempts on success
    await clearLoginAttempts(user.id, caller);

    const cookieStore = await cookies();
    let sessionToken = cookieStore.get('prism_session')?.value;

    // Only this parent's own live session is marked (#1529). Anything else in
    // the cookie (expired, revoked, or someone else's) is replaced by a new
    // session for the parent who entered the PIN.
    if (sessionToken) {
      const current = await validateSession(sessionToken);
      if (!current.ok || current.session.userId !== user.id) sessionToken = undefined;
    }

    // If no app session exists, create one so the login carries over
    if (!sessionToken) {
      const session = await createSession(user.id, user.role as 'parent', {
        userAgent: request.headers.get('user-agent') || undefined,
        ipAddress: request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip') || undefined,
      });

      if (session) {
        sessionToken = session.token;

        const secure = requestIsSecure(request);

        cookieStore.set('prism_session', session.token, {
          httpOnly: true,
          secure,
          sameSite: 'lax',
          expires: session.expiresAt,
          path: '/',
        });

        cookieStore.set('prism_user', user.id, {
          httpOnly: true,
          secure,
          sameSite: 'lax',
          expires: session.expiresAt,
          path: '/',
        });

        logActivity({
          userId: user.id,
          action: 'login',
          entityType: 'session',
          summary: `Logged in via settings: ${user.name}`,
        });
      }
    }

    // Set Redis flag for settings verification
    if (sessionToken) {
      await setSettingsVerified(sessionToken);
    }

    return NextResponse.json({
      verified: true,
      user: {
        id: user.id,
        name: user.name,
        role: user.role,
        color: user.color,
        avatarUrl: user.avatarUrl,
      },
    });
  } catch (error) {
    logError('Error verifying PIN:', error);
    return NextResponse.json(
      { error: 'Failed to verify PIN' },
      { status: 500 }
    );
  }
}
