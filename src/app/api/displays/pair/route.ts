/**
 * A screen waiting to be set up from a phone (#1003).
 *
 * POST: the code to show. A browser already waiting gets the same code back,
 *       so a reload does not strand a phone that has just scanned it.
 *       RESPONSE: { code: string, expiresIn: number (seconds) }
 * GET:  has it been claimed? { status: 'waiting' | 'claimed' | 'expired' }.
 *       On 'claimed' this browser becomes the new screen: it gets the signed
 *       display cookie and, if the parent chose so, the trusted-screen one.
 *
 * No sign-in: a new screen has none, and a code gives nothing until a parent
 * claims it (see claim/route.ts). Only the browser holding the httpOnly
 * pairing cookie can collect the result. Both work with the sign-in wall on.
 */
import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { issueTrustedDeviceToken, TRUSTED_DEVICE_COOKIE, TRUSTED_DEVICE_MAX_AGE_SECONDS } from '@/lib/auth/authWall';
import { setDisplayCookies } from '@/lib/auth/displayIdentity';
import { callerAddress } from '@/lib/auth/loginCaller';
import { requestIsSecure } from '@/lib/auth/requestIsSecure';
import { rateLimitGuard } from '@/lib/cache/rateLimit';
import {
  PAIRING_COOKIE,
  PAIRING_COOKIE_SECONDS,
  PAIRING_TTL_SECONDS,
  pairingState,
  startPairing,
} from '@/lib/displays/pairing';
import { logError } from '@/lib/utils/logError';

/** New codes one address may ask for while a code lasts. */
const NEW_CODES = 30;

function unavailable(error: unknown): NextResponse {
  logError('Display pairing failed:', error);
  return NextResponse.json({ error: 'Setting up from a phone is unavailable for a moment.' }, { status: 503 });
}

export async function POST(request: NextRequest) {
  try {
    const jar = await cookies();
    const now = await pairingState(jar.get(PAIRING_COOKIE)?.value);
    if (now.status === 'waiting') return NextResponse.json({ code: now.code, expiresIn: now.expiresIn });

    const limited = await rateLimitGuard(callerAddress(request), 'display-pair', NEW_CODES, PAIRING_TTL_SECONDS);
    if (limited) return limited;

    const { code, secret, expiresIn } = await startPairing();
    jar.set(PAIRING_COOKIE, secret, {
      httpOnly: true, secure: requestIsSecure(request), sameSite: 'lax', maxAge: PAIRING_COOKIE_SECONDS, path: '/',
    });
    return NextResponse.json({ code, expiresIn });
  } catch (error) {
    return unavailable(error);
  }
}

export async function GET(request: NextRequest) {
  try {
    const jar = await cookies();
    const state = await pairingState(jar.get(PAIRING_COOKIE)?.value);
    if (state.status !== 'claimed') return NextResponse.json({ status: state.status });

    const secure = requestIsSecure(request);
    setDisplayCookies(jar, state.displayId, secure);
    if (state.trustedId) {
      const kept = { secure, sameSite: 'lax' as const, maxAge: TRUSTED_DEVICE_MAX_AGE_SECONDS, path: '/' };
      jar.set(TRUSTED_DEVICE_COOKIE, issueTrustedDeviceToken(state.trustedId), { httpOnly: true, ...kept });
      // The readable marker Settings > Security keeps beside it.
      jar.set('prism_trusted_display', '1', { httpOnly: false, ...kept });
    }
    jar.set(PAIRING_COOKIE, '', { httpOnly: true, secure, sameSite: 'lax', maxAge: 0, path: '/' });
    return NextResponse.json({ status: 'claimed' });
  } catch (error) {
    return unavailable(error);
  }
}
