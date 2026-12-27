import { cookies, headers } from 'next/headers';
import { NextResponse } from 'next/server';
import { validateSession } from './session';
import { validateApiToken, type ApiTokenAuthResult } from './apiTokens';
import { PERMISSIONS, type RolePermissions } from '@/types/user';
import { db } from '@/lib/db/client';
import { settings } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { implicitIdentityAllowed } from './authWall';

export interface AuthResult {
  userId: string;
  role: 'parent' | 'child' | 'guest';
  /** Present only for API token auth. Undefined for session auth. */
  scopes?: string[];
}

/**
 * Extract and validate a Bearer token from the Authorization header.
 * Returns AuthResult on success, null if no bearer token or invalid.
 */
async function checkBearerToken(): Promise<AuthResult | null> {
  const headerStore = await headers();
  const authHeader = headerStore.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) return null;

  const rawToken = authHeader.slice(7);
  if (!rawToken) return null;

  const result: ApiTokenAuthResult | null = await validateApiToken(rawToken);
  if (!result) return null;
  // Propagate scopes so withAuth can enforce them
  return { userId: result.userId, role: result.role, scopes: result.scopes };
}

/**
 * A token whose scope list has no '*' is a narrow token: it may reach only the
 * endpoints that name one of its scopes.
 */
function isNarrowToken(auth: AuthResult): boolean {
  return auth.scopes !== undefined && !auth.scopes.includes('*');
}

export interface RequireAuthOptions {
  /**
   * The scope this endpoint belongs to. A narrow token passes only when it
   * carries this scope. Leave it out and only a full-access token (or a
   * session) passes, so an endpoint is closed to narrow tokens unless it
   * says otherwise.
   */
  tokenScope?: string;
}

/**
 * Validate the current request's session cookie.
 * Returns { userId, role } on success, or a 401 NextResponse on failure.
 *
 * Checks Bearer token first, then falls back to cookie auth. A narrow token
 * gets a 403 unless the endpoint names one of its scopes in `tokenScope`.
 *
 * A guest session is answered as a signed-out screen is: a guest reads what
 * the screens show (getDisplayAuth) and changes nothing.
 */
export async function requireAuth(
  options?: RequireAuthOptions
): Promise<AuthResult | NextResponse> {
  // 1. Check Bearer token (API tokens for machine-to-machine access)
  const bearerAuth = await checkBearerToken();
  if (bearerAuth) {
    if (
      isNarrowToken(bearerAuth) &&
      !(options?.tokenScope && bearerAuth.scopes!.includes(options.tokenScope))
    ) {
      return NextResponse.json(
        { error: 'Token scope does not permit this endpoint' },
        { status: 403 }
      );
    }
    return bearerAuth;
  }

  // 2. Fall back to cookie-based session auth
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('prism_session')?.value;

  if (!sessionToken) {
    return NextResponse.json(
      { error: 'Authentication required' },
      { status: 401 }
    );
  }

  const result = await validateSession(sessionToken);
  if (!result.ok) {
    if (result.reason === 'unavailable') {
      return NextResponse.json(
        { error: 'Service unavailable — session store unreachable' },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: 'Invalid or expired session' },
      { status: 401 }
    );
  }

  if (result.session.role === 'guest') {
    return NextResponse.json(
      { error: 'Authentication required' },
      { status: 401 }
    );
  }

  return { userId: result.session.userId, role: result.session.role };
}

/** Session cookie auth only; null when there is no valid session. */
async function sessionAuth(): Promise<AuthResult | null> {
  const cookieStore = await cookies();
  const sessionToken = cookieStore.get('prism_session')?.value;

  if (!sessionToken) {
    return null;
  }

  const result = await validateSession(sessionToken);
  if (!result.ok) return null;

  return { userId: result.session.userId, role: result.session.role };
}

/**
 * Optional authentication - returns user if logged in, null otherwise.
 * Use this for read-only endpoints that should work for guests.
 *
 * Checks Bearer token first, then falls back to cookie auth. A narrow token
 * is not a sign-in here: the caller is treated as signed out.
 */
export async function optionalAuth(): Promise<AuthResult | null> {
  const bearerAuth = await checkBearerToken();
  if (bearerAuth) return isNarrowToken(bearerAuth) ? null : bearerAuth;

  return sessionAuth();
}

/**
 * Server-side RBAC check. Returns a 403 response if the user lacks
 * the given permission, or null if the check passes.
 *
 * API-token callers are authorized by their scope list, NOT by RBAC: every
 * token authenticates as role 'parent' (see validateApiToken), so an RBAC-only
 * check would let a narrowly scoped token (e.g. 'voice') pass every
 * parent-gated route. For token auth we require the token to carry '*' or the
 * named permission as a scope — matching withAuth()'s tokenHasScope semantics.
 */
export function requireRole(
  auth: AuthResult,
  permission: keyof RolePermissions
): NextResponse | null {
  if (auth.scopes !== undefined) {
    if (!auth.scopes.includes('*') && !auth.scopes.includes(permission)) {
      return NextResponse.json(
        { error: 'Forbidden' },
        { status: 403 }
      );
    }
    return null;
  }

  if (!PERMISSIONS[auth.role][permission]) {
    return NextResponse.json(
      { error: 'Forbidden' },
      { status: 403 }
    );
  }
  return null;
}

/** The configured display user's id, or null when none is set. */
async function displayUserId(): Promise<string | null> {
  try {
    const [setting] = await db
      .select()
      .from(settings)
      .where(eq(settings.key, 'displayUserId'));

    return setting?.value ? (setting.value as string) : null;
  } catch {
    return null;
  }
}

/**
 * Tries optionalAuth() first; if no session, falls back to the
 * configured display user (read-only guest access for the family display).
 *
 * A narrow token reads as the display does: it gets the display identity as a
 * guest, with its scopes kept so the route still knows a token is calling.
 */
export async function getDisplayAuth(): Promise<AuthResult | null> {
  const bearerAuth = await checkBearerToken();
  if (bearerAuth) {
    if (!isNarrowToken(bearerAuth)) return bearerAuth;
    // A valid token is a credential, so it reads what the display reads
    // whether or not the authentication wall is on.
    const userId = await displayUserId();
    return userId ? { userId, role: 'guest', scopes: bearerAuth.scopes } : null;
  }

  const auth = await sessionAuth();
  if (auth) return auth;

  // The implicit display identity is what makes Prism readable by anyone who
  // can reach the port. With the authentication wall on (#339) it is withdrawn
  // from everything except a device a parent marked as trusted, which is how
  // the kitchen screen keeps working. Gating here rather than only in the proxy
  // is the point: the proxy redirects browsers, this is what stops the API
  // answering.
  if (!(await implicitIdentityAllowed())) return null;

  const userId = await displayUserId();
  return userId ? { userId, role: 'guest' } : null;
}
