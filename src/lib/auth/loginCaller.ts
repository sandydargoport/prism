/**
 * Who is trying a PIN, for counting sign-in attempts (#1523).
 *
 * A screen that proves what it is, with the signed display cookie or the
 * trusted-device cookie, is a known caller: it gets an allowance of its own,
 * so wrong guesses from anywhere else cannot lock the kitchen wall out.
 *
 * Anyone else is counted by the address the request came from. That address
 * comes from a header the caller can set (Next keeps a client's
 * X-Forwarded-For), so it is only ever used to add a limit, never to lift
 * one: the member-wide count still applies to every unknown caller.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { logActivity } from '@/lib/services/auditLog';
import { DISPLAY_COOKIE, readDisplayToken } from './displayIdentity';
import { TRUSTED_DEVICE_COOKIE, verifyTrustedDeviceToken } from './authWall';
import { deviceLabel } from './deviceLabel';

export interface LoginCaller {
  /** Stable key for the attempt counters. Never shown to anyone. */
  key: string;
  /** True for a screen that proved itself with a signed cookie. */
  known: boolean;
  /** Plain words for the activity log, e.g. "Chrome on Android". */
  label: string;
}

/** The first address in X-Forwarded-For, else X-Real-IP, else "unknown". */
export function callerAddress(request: Pick<NextRequest, 'headers'>): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.headers.get('x-real-ip')?.trim() || 'unknown';
}

export function loginCaller(request: Pick<NextRequest, 'headers' | 'cookies'>): LoginCaller {
  const label = deviceLabel(request.headers.get('user-agent') ?? undefined);

  const displayId = readDisplayToken(request.cookies.get(DISPLAY_COOKIE)?.value);
  if (displayId) return { key: `display:${displayId}`, known: true, label: `${label}, a named screen` };

  if (verifyTrustedDeviceToken(request.cookies.get(TRUSTED_DEVICE_COOKIE)?.value)) {
    return { key: 'trusted', known: true, label: `${label}, a trusted screen` };
  }

  return { key: `addr:${callerAddress(request)}`, known: false, label };
}

/** The answer when the attempt store cannot be reached: no PIN is checked. */
export function attemptStoreDown(): NextResponse {
  return NextResponse.json(
    { error: 'Sign-in is unavailable for a moment. Try again shortly.', unavailable: true },
    { status: 503 },
  );
}

/** A wrong PIN goes to the activity log with the member and the device (#1523). */
export function logFailedPin(member: { id: string; name: string }, caller: LoginCaller, where: string): void {
  logActivity({
    userId: member.id,
    action: 'pin_failed',
    entityType: 'session',
    summary: `Wrong PIN for ${member.name} (${where}) from ${caller.label}`,
    metadata: { device: caller.label, known: caller.known, where },
  });
}
