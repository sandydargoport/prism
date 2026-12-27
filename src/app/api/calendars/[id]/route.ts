/**
 *
 * Handles HTTP requests for individual calendar sources.
 *
 * ENDPOINT: /api/calendars/[id]
 * - GET:    Get single calendar source details
 * - PATCH:  Update calendar source (enable/disable, rename, etc.)
 * - DELETE: Remove calendar source
 *
 */

import { invalidateEntities } from '@/lib/cache/cacheKeys';
import { parseDisplayRules } from '@/lib/calendar/displayRules';
import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireRole } from '@/lib/auth';
import { withoutErrorText } from '@/lib/auth/redact';
import { db } from '@/lib/db/client';
import { calendarSources, events } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { logError } from '@/lib/utils/logError';
import { addTombstone } from '@/lib/services/settingsTombstone';
import { DISMISSED_GOOGLE_CALENDARS_KEY } from '@/lib/integrations/google-calendar';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/calendars/[id]
 * Gets a single calendar source with sync status
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: 'Calendar ID is required' }, { status: 400 });
  }

  try {
    const calendar = await db.query.calendarSources.findFirst({
      where: eq(calendarSources.id, id),
      with: {
        user: {
          columns: {
            id: true,
            name: true,
            color: true,
          },
        },
      },
    });

    if (!calendar) {
      return NextResponse.json({ error: 'Calendar not found' }, { status: 404 });
    }

    // The same split as the calendar list (#809).
    const parent = requireRole(auth, 'canModifySettings') === null;
    return NextResponse.json({
      id: calendar.id,
      provider: calendar.provider,
      ...(parent && { sourceCalendarId: calendar.sourceCalendarId }),
      dashboardCalendarName: calendar.dashboardCalendarName,
      displayName: calendar.displayName,
      color: calendar.color,
      enabled: calendar.enabled,
      lastSynced: calendar.lastSynced?.toISOString() || null,
      syncErrors: parent ? calendar.syncErrors : withoutErrorText(calendar.syncErrors),
      createdAt: calendar.createdAt.toISOString(),
      user: calendar.user,
    });
  } catch (error) {
    logError('Error fetching calendar:', error);
    return NextResponse.json(
      { error: 'Failed to fetch calendar' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/calendars/[id]
 * Updates a calendar source
 *
 * REQUEST BODY:
 * {
 *   enabled?: boolean
 *   dashboardCalendarName?: string
 *   color?: string
 * }
 */
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  const forbidden = requireRole(auth, 'canManageIntegrations');
  if (forbidden) return forbidden;

  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: 'Calendar ID is required' }, { status: 400 });
  }

  try {
    const body = await request.json();

    // Check if calendar exists
    const existing = await db.query.calendarSources.findFirst({
      where: eq(calendarSources.id, id),
    });

    if (!existing) {
      return NextResponse.json({ error: 'Calendar not found' }, { status: 404 });
    }

    // Build update object
    const updates: Partial<typeof calendarSources.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (typeof body.enabled === 'boolean') {
      updates.enabled = body.enabled;

      // When user manually re-enables a calendar, set userOverride flag
      // so sync won't auto-disable it again, and clear failure counters
      if (body.enabled) {
        const prevErrors = (existing.syncErrors as Record<string, unknown>) || {};
        if (prevErrors.autoDisabled || prevErrors.consecutiveFailures || prevErrors.consecutiveNotFound) {
          updates.syncErrors = {
            userOverride: true,
            previousError: prevErrors.lastError || null,
            restoredAt: new Date().toISOString(),
          };
        }
      }
    }

    if (body.dashboardCalendarName && typeof body.dashboardCalendarName === 'string') {
      updates.dashboardCalendarName = body.dashboardCalendarName.trim();
    }

    // Handle userId - can be a string (assign) or null (unassign)
    if ('userId' in body) {
      updates.userId = body.userId || null;
    }

    // Handle isFamily flag
    if (typeof body.isFamily === 'boolean') {
      updates.isFamily = body.isFamily;
      // If marking as family, clear the userId
      if (body.isFamily) {
        updates.userId = null;
      }
    }

    // Handle groupId assignment
    if ('groupId' in body) {
      updates.groupId = body.groupId || null;
    }

    // Handle showInEventModal flag
    if (typeof body.showInEventModal === 'boolean') {
      updates.showInEventModal = body.showInEventModal;
    }

    // Display rules (#877): only the known rules, in their shapes; null clears.
    if ('displayRules' in body) {
      updates.displayRules = parseDisplayRules(body.displayRules);
    }

    // Handle the life-events calendar flag. Only this single key is accepted
    // and it is merged server-side — providerConfig also carries CalDAV
    // credentials (serverUrl, username), so accepting a client-supplied object
    // wholesale would let a caller overwrite or clear them.
    if (typeof body.lifeEventsCalendar === 'boolean') {
      const [current] = await db
        .select({ providerConfig: calendarSources.providerConfig })
        .from(calendarSources)
        .where(eq(calendarSources.id, id));
      const cfg = (current?.providerConfig as Record<string, unknown> | null) ?? {};
      updates.providerConfig = { ...cfg, lifeEventsCalendar: body.lifeEventsCalendar };
    }

    if (body.color) {
      if (!/^#[0-9A-Fa-f]{6}$/.test(body.color)) {
        return NextResponse.json(
          { error: 'Color must be a valid hex color (e.g., #3B82F6)' },
          { status: 400 }
        );
      }
      updates.color = body.color;
    }

    // Update the calendar
    const [updated] = await db
      .update(calendarSources)
      .set(updates)
      .where(eq(calendarSources.id, id))
      .returning();

    if (!updated) {
      return NextResponse.json(
        { error: 'Failed to update calendar' },
        { status: 500 }
      );
    }
    // Events and calendar groups are served from a cache and carry this
    // calendar's colour, name, enabled flag and display rules (#877, #1226).
    await invalidateEntities('events', 'calendar-groups');

    return NextResponse.json({
      id: updated.id,
      provider: updated.provider,
      dashboardCalendarName: updated.dashboardCalendarName,
      displayName: updated.displayName,
      color: updated.color,
      enabled: updated.enabled,
      displayRules: updated.displayRules ?? null,
      lastSynced: updated.lastSynced?.toISOString() || null,
      updatedAt: updated.updatedAt.toISOString(),
    });
  } catch (error) {
    logError('Error updating calendar:', error);
    return NextResponse.json(
      { error: 'Failed to update calendar' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/calendars/[id]
 * Removes a calendar source and all its events
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  const forbidden = requireRole(auth, 'canManageIntegrations');
  if (forbidden) return forbidden;

  const { id } = await params;

  if (!id) {
    return NextResponse.json({ error: 'Calendar ID is required' }, { status: 400 });
  }

  try {
    // Check if calendar exists
    const existing = await db.query.calendarSources.findFirst({
      where: eq(calendarSources.id, id),
    });

    if (!existing) {
      return NextResponse.json({ error: 'Calendar not found' }, { status: 404 });
    }

    // Delete the calendar (events will be cascade deleted)
    await db.delete(calendarSources).where(eq(calendarSources.id, id));
    await invalidateEntities('events', 'calendar-groups');

    // If it's a Google calendar, tombstone it (with its name) so discovery won't
    // recreate it on the next connect/re-auth. Reversible via Manage Calendars →
    // Removed calendars → Restore.
    if (existing.provider === 'google' && existing.sourceCalendarId) {
      await addTombstone(DISMISSED_GOOGLE_CALENDARS_KEY, {
        id: existing.sourceCalendarId,
        name: existing.dashboardCalendarName || existing.displayName || existing.sourceCalendarId,
      });
    }

    return NextResponse.json({
      message: 'Calendar deleted successfully',
      deletedId: id,
    });
  } catch (error) {
    logError('Error deleting calendar:', error);
    return NextResponse.json(
      { error: 'Failed to delete calendar' },
      { status: 500 }
    );
  }
}
