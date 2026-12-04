/**
 * POST /api/task-sources/google-stored-token
 *
 * Open the Google Tasks list picker with a token Prism already holds (#1439).
 *
 * A LAN-only install connects Google by pasting a refresh token, because
 * Google refuses a private address as a sign-in redirect. That paste opens
 * the list picker once. Connecting a second list used to need the browser
 * sign-in (which cannot work on that address) or a second paste. Once this
 * user has a Google Tasks list connected, its stored refresh token already
 * covers every list in the account, so this route refreshes it on the server,
 * checks Google still grants the Tasks scope, and parks the tokens where the
 * picker reads them. The picker and /api/task-sources/finalize run unchanged.
 *
 * Body: { taskListId?: string } (the Prism list to pair; omit for a new list)
 * Reply: { usable: true, pickerUrl } or { usable: false, reason }, where
 * reason is no_stored_token, no_tasks_scope or token_rejected. Not usable is
 * an expected answer, not an error: the client then falls back to the
 * browser sign-in, or explains why it cannot.
 *
 * Security: same guard as the browser connect route (canManageIntegrations).
 * Only the caller's own stored token is used. The refresh token and client
 * secret never leave the server and are never logged; the reply carries only
 * the flag and the picker URL.
 */
import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { z } from 'zod';
import { requireAuth, requireRole } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { taskSources } from '@/lib/db/schema';
import { decrypt } from '@/lib/utils/crypto';
import { logError } from '@/lib/utils/logError';
import { refreshAccessToken, TokenRevokedError } from '@/lib/integrations/google-calendar';
import { detectCapabilities } from '@/lib/integrations/googleManualScopes';
import { stashGoogleTasksTokens } from '@/lib/integrations/googleManualConnect';

const bodySchema = z.object({ taskListId: z.guid().optional() });

/** The same landing URLs the browser callback redirects to. */
function pickerUrl(taskListId: string | undefined): string {
  return taskListId
    ? `/settings?section=integrations&selectGoogleTasksList=true&taskListId=${taskListId}#google-tasks`
    : '/settings?section=integrations&selectGoogleTasksList=true&newConnection=true#google-tasks';
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  const forbidden = requireRole(auth, 'canManageIntegrations');
  if (forbidden) return forbidden;

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    // An empty body means "new list".
  }
  const parsed = bodySchema.safeParse(body ?? {});
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_input', message: 'taskListId must be a list id.' }, { status: 400 });
  }
  const { taskListId } = parsed.data;

  try {
    // The caller's most recently updated Google Tasks connection that still
    // holds a refresh token.
    const [stored] = await db
      .select({ refreshToken: taskSources.refreshToken, accountEmail: taskSources.accountEmail })
      .from(taskSources)
      .where(
        and(
          eq(taskSources.userId, auth.userId),
          eq(taskSources.provider, 'google_tasks'),
          isNotNull(taskSources.refreshToken),
        ),
      )
      .orderBy(desc(taskSources.updatedAt))
      .limit(1);

    if (!stored?.refreshToken) {
      return NextResponse.json({ usable: false, reason: 'no_stored_token' });
    }

    const refreshToken = decrypt(stored.refreshToken);

    let tokens;
    try {
      tokens = await refreshAccessToken(refreshToken);
    } catch (err) {
      // Revoked, expired, or minted for a different client than the one now
      // stored. Either way a fresh sign-in or paste is the fix. Log only the
      // category, never Google's reply, which can echo request details.
      logError(
        'task-sources/google-stored-token: refresh failed',
        err instanceof TokenRevokedError ? 'revoked' : 'unexpected',
      );
      return NextResponse.json({ usable: false, reason: 'token_rejected' });
    }

    // Scopes are fixed when a token is authorised. A token without Tasks
    // cannot list task lists however often it is refreshed.
    if (!detectCapabilities(tokens.scope ?? '').includes('tasks')) {
      return NextResponse.json({ usable: false, reason: 'no_tasks_scope' });
    }

    await stashGoogleTasksTokens({
      userId: auth.userId,
      taskListId,
      accessToken: tokens.access_token,
      refreshToken,
      expiresIn: tokens.expires_in,
      accountEmail: stored.accountEmail,
    });

    return NextResponse.json({ usable: true, pickerUrl: pickerUrl(taskListId) });
  } catch (err) {
    logError('task-sources/google-stored-token failed', err instanceof Error ? err.name : 'error');
    return NextResponse.json(
      { error: 'internal_error', message: 'Could not open the Google Tasks list picker. Please try again.' },
      { status: 500 },
    );
  }
}
