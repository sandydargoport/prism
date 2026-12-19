import { NextRequest, NextResponse } from 'next/server';
import { INVALID, badFilter, oneOfFilter } from '@/lib/cache/listFilters';
import { requireSettingsPin } from '@/lib/auth/settingsAuth';
import { isEmail } from '@/lib/utils/isEmail';
import { requireAuth, requireRole, optionalAuth } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { users } from '@/lib/db/schema';
import { memberOrder } from '@/lib/db/memberOrder';

import bcrypt from 'bcryptjs';
import { getCached } from '@/lib/cache/redis';
import { invalidateEntity } from '@/lib/cache/cacheKeys';
import { logActivity } from '@/lib/services/auditLog';
import { logError } from '@/lib/utils/logError';
import { DEFAULT_PIN_LENGTH } from '@/lib/constants';
import { PASSCODE_LENGTH_OPTIONS, describePin, isPinKind, lengthAllowed, lengthBounds, pinMatches, pinNoun, type PinKind } from '@/lib/auth/pinKind';
import { setupWindowOpen } from '@/lib/setup';
import { isHexColor } from '@/lib/constants/memberColors';
import { AVATAR_URL_ERROR, isMemberAvatarUrl } from '@/lib/constants/memberAvatar';
import type { PublicMemberField } from './publicShape';

interface FamilyMemberResponse {
  id: string;
  name: string;
  role: 'parent' | 'child' | 'guest';
  color: string;
  email: string | null;
  avatarUrl: string | null;
  hasPin: boolean;
  /** Per-member PIN length (4/5/6). Not sensitive — every PIN pad needs it. */
  pinLength: number;
  pinKind: string;
  createdAt: string;
}

/** Display-only shape returned to unauthenticated callers (no UUIDs). */
type PublicFamilyMemberResponse = {
  /** Always '' — never a real UUID; loginIndex is the login token. */
  id: '';
  loginIndex: number;
  name: string;
  /**
   * Not sensitive on its own — the avatars on screen already show who is a
   * parent — and the Settings PIN gate needs it to filter before the user has
   * authenticated.
   */
  role: 'parent' | 'child' | 'guest';
  color: string;
  avatarUrl: string | null;
  /**
   * Per-member PIN length. The login pad needs it to know how many digits to
   * expect before anyone has authenticated.
   *
   * This IS a small disclosure — it tells an observer how many digits to watch
   * for — but the pad cannot render its dots or auto-submit without it.
   * Removing it means changing three hand-rolled pads, not this endpoint.
   */
  pinLength: number;
  pinKind: string;
};

// Every key above must appear in PUBLIC_MEMBER_FIELDS and vice versa. Adding a
// field to one without the other fails here, which is the point: the list is
// what the disclosure test reads, so it cannot drift from what is served.
type _FieldsMatch = PublicMemberField extends keyof PublicFamilyMemberResponse
  ? keyof PublicFamilyMemberResponse extends PublicMemberField
    ? true
    : ['field in response but not in PUBLIC_MEMBER_FIELDS']
  : ['field in PUBLIC_MEMBER_FIELDS but not in response'];
const _fieldsMatch: _FieldsMatch = true;
void _fieldsMatch;

/**
 * Deliberately NOT in the unauthenticated response: `hasPin`.
 *
 * It names which members are undefended, which is precisely the thing worth
 * knowing before choosing who to target, and it is not visible on the display
 * the way names, faces and roles already are. Every consumer of it lives in
 * /settings or /setup, both of which read the authenticated branch below.
 */

export async function GET(request: NextRequest) {
  try {
    const auth = await optionalAuth();

    // -----------------------------------------------------------------------
    // Unauthenticated: return display-only list with ordinal login indices.
    // No UUIDs exposed — the login endpoint accepts memberIndex instead.
    // -----------------------------------------------------------------------
    if (!auth) {
      // Setup-bootstrap: before setup completes there's no session yet, but the
      // wizard needs REAL member ids to display + edit the family it's building
      // (going back to the Family step, or reloading, must re-show the members).
      // Mirrors the POST/PATCH/DELETE bootstrap exception; the window closes the
      // instant setupComplete is set. Returned fresh (never cached) so real ids
      // can't leak into the cached public response.
      const setupOpen = await setupWindowOpen();
      if (setupOpen instanceof NextResponse) return setupOpen;
      if (setupOpen) {
        const rows = await db
          .select({
            id: users.id,
            name: users.name,
            role: users.role,
            color: users.color,
            avatarUrl: users.avatarUrl,
            pin: users.pin,
            pinLength: users.pinLength,
            pinKind: users.pinKind,
          })
          .from(users)
          .orderBy(...memberOrder);
        const members = rows.map((user) => ({
          id: user.id,
          name: user.name,
          role: user.role as 'parent' | 'child' | 'guest',
          color: user.color,
          avatarUrl: user.avatarUrl,
          hasPin: !!user.pin,
          pinLength: user.pinLength,
          pinKind: user.pinKind,
        }));
        return NextResponse.json({ members, total: members.length });
      }

      const data = await getCached('family:public', async () => {
        const results = await db
          .select({
            name: users.name,
            role: users.role,
            color: users.color,
            avatarUrl: users.avatarUrl,
            pin: users.pin,
            pinLength: users.pinLength,
            pinKind: users.pinKind,
          })
          .from(users)
          .orderBy(...memberOrder);

        const members: PublicFamilyMemberResponse[] = results.map((user, index) => {
          // The type is keyed off PUBLIC_MEMBER_FIELDS, so adding a property
          // here without adding it to that list is a compile error — and that
          // list is what the disclosure test asserts against.
          return {
            id: '' as const,
            loginIndex: index,
            name: user.name,
            role: user.role as 'parent' | 'child' | 'guest',
            color: user.color,
            avatarUrl: user.avatarUrl,
            pinLength: user.pinLength,
            pinKind: user.pinKind,
          };
        });

        return { members, total: members.length };
      }, 600);

      return NextResponse.json(data);
    }

    // -----------------------------------------------------------------------
    // Authenticated: return full data including UUIDs (existing behaviour).
    // -----------------------------------------------------------------------
    const { searchParams } = new URL(request.url);
    // Checked before it reaches the cache key (#1535).
    const role = oneOfFilter(searchParams.get('role'), ['parent', 'child', 'guest'] as const);
    if (role === INVALID) return badFilter('role');
    const cacheKey = role ? `family:role:${role}` : 'family:all';

    const data = await getCached(cacheKey, async () => {
      const results = await db
        .select({
          id: users.id,
          name: users.name,
          role: users.role,
          color: users.color,
          email: users.email,
          avatarUrl: users.avatarUrl,
          pin: users.pin,
          pinLength: users.pinLength,
            pinKind: users.pinKind,
          createdAt: users.createdAt,
        })
        .from(users)
        .orderBy(...memberOrder);

      let filteredResults = results;
      if (role) {
        filteredResults = results.filter((u) => u.role === role);
      }

      const members: FamilyMemberResponse[] = filteredResults.map((user) => ({
        id: user.id,
        name: user.name,
        role: user.role as 'parent' | 'child' | 'guest',
        color: user.color,
        email: user.email,
        avatarUrl: user.avatarUrl,
        hasPin: !!user.pin,
        pinLength: user.pinLength,
        pinKind: user.pinKind,
        createdAt: user.createdAt.toISOString(),
      }));

      return { members, total: members.length };
    }, 600);

    return NextResponse.json(data);
  } catch (error) {
    logError('Error fetching family members:', error);
    return NextResponse.json(
      { error: 'Failed to fetch family members' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  const authResult = await requireAuth();
  let auth: { userId: string; role: 'parent' | 'child' | 'guest' } | null = null;

  if (authResult instanceof NextResponse) {
    const setupOpen = await setupWindowOpen();
    if (setupOpen instanceof NextResponse) return setupOpen;
    const allowUnauthedSetup = setupOpen;
    // After setup is complete, normal auth is always required.
    if (!allowUnauthedSetup) return authResult;
    // During setup bootstrap we permit member creation without an active session.
  } else {
    auth = authResult;
    // Outside setup, enforce normal parent permission.
    const forbidden = requireRole(auth, 'canManageUsers');
    if (forbidden) return forbidden;
    const pinGate = await requireSettingsPin(auth);
    if (pinGate) return pinGate;
  }

  try {
    const body = await request.json();

    if (!body.name || typeof body.name !== 'string') {
      return NextResponse.json(
        { error: 'Name is required' },
        { status: 400 }
      );
    }

    const trimmedName = body.name.trim();
    if (!trimmedName) {
      return NextResponse.json(
        { error: 'Name is required' },
        { status: 400 }
      );
    }

    // Names must be unique (case-insensitive, trimmed) — two members with the
    // same name break login/admin member selection, which key off name alone
    // in several places (e.g. ordinal member selection, avatar-grid taps).
    const existingNames = await db.select({ name: users.name }).from(users);
    if (existingNames.some((u) => u.name.trim().toLowerCase() === trimmedName.toLowerCase())) {
      return NextResponse.json(
        { error: `A member named "${trimmedName}" already exists. Please use a different name.` },
        { status: 409 }
      );
    }

    if (!body.role || !['parent', 'child', 'guest'].includes(body.role)) {
      return NextResponse.json(
        { error: 'Role must be "parent", "child", or "guest"' },
        { status: 400 }
      );
    }

    if (!isHexColor(body.color)) {
      return NextResponse.json(
        { error: 'Color must be a valid hex color (e.g., #3B82F6)' },
        { status: 400 }
      );
    }

    if (body.avatarUrl !== undefined && !isMemberAvatarUrl(body.avatarUrl)) {
      return NextResponse.json({ error: AVATAR_URL_ERROR }, { status: 400 });
    }

    // Per-member PIN length: an explicit, valid `pinLength` on the request
    // wins; otherwise fall back to the plain built-in default (there is no
    // family-wide default setting any more — every member's length is their
    // own choice, made at creation time).
    // A PIN or a passcode (#1197); a new member has a PIN unless asked.
    if (body.pinKind !== undefined && !isPinKind(body.pinKind)) {
      return NextResponse.json({ error: "pinKind must be 'digits' or 'passcode'" }, { status: 400 });
    }
    const memberPinKind: PinKind = isPinKind(body.pinKind) ? body.pinKind : 'digits';
    let memberPinLength = memberPinKind === 'passcode' ? PASSCODE_LENGTH_OPTIONS[0] : DEFAULT_PIN_LENGTH;
    if (body.pinLength !== undefined) {
      const n = Math.round(Number(body.pinLength));
      if (!lengthAllowed(memberPinKind, n)) {
        const [lo, hi] = lengthBounds(memberPinKind);
        return NextResponse.json(
          { error: `pinLength must be between ${lo} and ${hi} for a ${pinNoun(memberPinKind)}` },
          { status: 400 }
        );
      }
      memberPinLength = n;
    }

    let hashedPin: string | null = null;
    if (body.pin) {
      const pin = typeof body.pin === 'string' && memberPinKind === 'passcode' ? body.pin.toLowerCase() : String(body.pin);
      if (!pinMatches(memberPinKind, memberPinLength, pin)) {
        return NextResponse.json(
          { error: `${memberPinKind === 'passcode' ? 'Passcode' : 'PIN'} must be exactly ${describePin(memberPinKind, memberPinLength)}` },
          { status: 400 }
        );
      }
      hashedPin = await bcrypt.hash(pin, 12);
    }

    if (body.email && typeof body.email === 'string') {
      if (!isEmail(body.email)) {
        return NextResponse.json(
          { error: 'Invalid email format' },
          { status: 400 }
        );
      }
    }

    const [newMember] = await db
      .insert(users)
      .values({
        name: trimmedName,
        role: body.role,
        color: body.color,
        pin: hashedPin,
        pinLength: memberPinLength,
        pinKind: memberPinKind,
        email: body.email?.trim() || null,
        avatarUrl: body.avatarUrl || null,
        preferences: body.preferences || {},
      })
      .returning();

    if (!newMember) {
      return NextResponse.json(
        { error: 'Failed to create family member' },
        { status: 500 }
      );
    }

    const response: FamilyMemberResponse = {
      id: newMember.id,
      name: newMember.name,
      role: newMember.role as 'parent' | 'child' | 'guest',
      color: newMember.color,
      email: newMember.email,
      avatarUrl: newMember.avatarUrl,
      hasPin: !!hashedPin,
      pinLength: newMember.pinLength,
      pinKind: newMember.pinKind,
      createdAt: newMember.createdAt.toISOString(),
    };

    await invalidateEntity('family');

    if (auth) {
      logActivity({
        userId: auth.userId,
        action: 'create',
        entityType: 'user',
        entityId: newMember.id,
        summary: `Added member: ${newMember.name}`,
      });
    }

    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    logError('Error creating family member:', error);
    return NextResponse.json(
      { error: 'Failed to create family member' },
      { status: 500 }
    );
  }
}
