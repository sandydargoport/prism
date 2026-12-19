/**
 *
 * ENDPOINT: /api/chores
 * - GET:  List all chores (with optional filters)
 * - POST: Create a new chore
 *
 * QUERY PARAMETERS (GET):
 * - assignedTo: Filter by user ID
 * - enabled: Filter by enabled status (default: true)
 *
 * EXAMPLE:
 * GET /api/chores?assignedTo=user-uuid&enabled=true
 *
 */

import { NextRequest, NextResponse } from 'next/server';
import { INVALID, badFilter, idFilter } from '@/lib/cache/listFilters';
import { requireAuth, requireRole, getDisplayAuth } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { chores, users, choreCompletions, pets } from '@/lib/db/schema';
import { eq, and, asc, desc, inArray, isNull, isNotNull, or, lte, gte, lt, count } from 'drizzle-orm';
import { createChoreSchema, validateRequest } from '@/lib/validations';
import { applyReminderRules } from '@/lib/utils/reminders';
import { getCached } from '@/lib/cache/redis';
import { getHouseholdTimezone } from '@/lib/householdTimezone';
import { dayWindowUtc, todayKey } from '@/lib/utils/zonedDate';
import { invalidateEntity } from '@/lib/cache/cacheKeys';
import { logActivity } from '@/lib/services/auditLog';
import { formatChoreRow } from '@/lib/utils/formatters';
import { logError } from '@/lib/utils/logError';

/**
 * GET /api/chores
 * Lists all chores with optional filtering.
 */
export async function GET(request: NextRequest) {
  const auth = await getDisplayAuth();
  if (!auth) {
    return NextResponse.json({ chores: [] });
  }

  try {
    const { searchParams } = new URL(request.url);
    // Checked before it reaches the cache key (#1535).
    const assignedTo = idFilter(searchParams.get('assignedTo'));
    if (assignedTo === INVALID) return badFilter('assignedTo');
    const enabledOnly = searchParams.get('enabled') !== 'false';
    // When true, return future-dated chores too (calendar overlay needs them
    // so a chore dragged onto a date later this month doesn't disappear).
    // The chores list page omits this and gets only currently-due items.
    const includeFuture = searchParams.get('includeFuture') === 'true';

    // The household's today, not the server's. In the key so the cached list
    // rolls over at the household's midnight.
    const timeZone = await getHouseholdTimezone();
    const today = todayKey(timeZone);
    const cacheKey = `chores:${assignedTo || 'all'}:${enabledOnly}:future=${includeFuture}:${today}`;

    const data = await getCached(cacheKey, async () => {
      // First, get all pending completions
      const pendingCompletions = await db
        .select({
          choreId: choreCompletions.choreId,
          completionId: choreCompletions.id,
          completedAt: choreCompletions.completedAt,
          completedById: choreCompletions.completedBy,
          completedByName: users.name,
          completedByColor: users.color,
        })
        .from(choreCompletions)
        .innerJoin(users, eq(choreCompletions.completedBy, users.id))
        .where(isNull(choreCompletions.approvedBy));

      const pendingMap = new Map<string, {
        completionId: string;
        completedAt: string;
        completedBy: { id: string; name: string; color: string };
      }>();

      const choreIdsWithPending = new Set<string>();

      for (const pc of pendingCompletions) {
        choreIdsWithPending.add(pc.choreId);
        pendingMap.set(pc.choreId, {
          completionId: pc.completionId,
          completedAt: pc.completedAt.toISOString(),
          completedBy: {
            id: pc.completedById,
            name: pc.completedByName,
            color: pc.completedByColor,
          },
        });
      }

      // Build base query for all matching chores
      const query = db
        .select({
          id: chores.id,
          title: chores.title,
          description: chores.description,
          category: chores.category,
          frequency: chores.frequency,
          customIntervalDays: chores.customIntervalDays,
          startDay: chores.startDay,
          lastCompleted: chores.lastCompleted,
          nextDue: chores.nextDue,
          nextDueTime: chores.nextDueTime,
          roundDue: chores.roundDue,
          timesPerDay: chores.timesPerDay,
          kind: chores.kind,
          petId: chores.petId,
          petName: pets.name,
          petColor: pets.color,
          pointValue: chores.pointValue,
          requiresApproval: chores.requiresApproval,
          enabled: chores.enabled,
          createdAt: chores.createdAt,
          assignedToId: chores.assignedTo,
          assignedToName: users.name,
          assignedToColor: users.color,
          assignedToAvatar: users.avatarUrl,
        })
        .from(chores)
        .leftJoin(users, eq(chores.assignedTo, users.id))
        .leftJoin(pets, eq(chores.petId, pets.id))
        // Title breaks a tie, so chores made together keep one order
        // whatever plan the joins get.
        .orderBy(desc(chores.createdAt), asc(chores.title));

      // Apply filters
      const conditions = [];
      if (assignedTo) {
        conditions.push(eq(chores.assignedTo, assignedTo));
      }
      if (enabledOnly) {
        conditions.push(eq(chores.enabled, true));
      }

      const results = await query.where(and(...conditions));

      // Filter to show chores that are either:
      // 1. Due today or earlier (nextDue <= today or no nextDue)
      // 2. Have a pending completion awaiting approval
      // 3. Were completed within the last 24 hours (so they still appear as "done" in the UI)
      // When includeFuture=true (calendar overlay), skip the date filter so
      // future-dated chores remain visible after a drag-and-drop reschedule.
      const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const filteredResults = includeFuture
        ? results
        : results.filter(row => {
            const isDue = !row.nextDue || row.nextDue <= today;
            const hasPending = choreIdsWithPending.has(row.id);
            const recentlyCompleted = row.lastCompleted && row.lastCompleted > oneDayAgo;
            return isDue || hasPending || recentlyCompleted;
          });

      // Approved ticks today, for a chore done more than once a day (#1107).
      const { start, end } = dayWindowUtc(today, timeZone);
      const ticks = await db
        .select({ choreId: choreCompletions.choreId, n: count() })
        .from(choreCompletions)
        .where(and(
          isNotNull(choreCompletions.approvedBy),
          gte(choreCompletions.completedAt, start),
          lt(choreCompletions.completedAt, end),
        ))
        .groupBy(choreCompletions.choreId);
      const doneToday = new Map(ticks.map((t) => [t.choreId, Number(t.n)]));

      // A chore for a pet (#856): today's ticks with who and when, approved or
      // waiting, so the house can see the dog was fed at 7:40 and not feed it again.
      const petChoreIds = filteredResults.filter((r) => r.petId).map((r) => r.id);
      const petTicks = petChoreIds.length === 0 ? [] : await db
        .select({ choreId: choreCompletions.choreId, at: choreCompletions.completedAt, name: users.name, color: users.color })
        .from(choreCompletions)
        .innerJoin(users, eq(choreCompletions.completedBy, users.id))
        .where(and(
          inArray(choreCompletions.choreId, petChoreIds),
          gte(choreCompletions.completedAt, start),
          lt(choreCompletions.completedAt, end),
        ))
        .orderBy(asc(choreCompletions.completedAt));
      const ticksByChore = new Map<string, Array<{ at: string; by: { name: string; color: string } }>>();
      for (const k of petTicks) {
        ticksByChore.set(k.choreId, [...(ticksByChore.get(k.choreId) ?? []), { at: k.at.toISOString(), by: { name: k.name, color: k.color } }]);
      }

      const formattedChores = filteredResults.map(row => {
        const pendingCompletion = pendingMap.get(row.id);
        return {
          ...formatChoreRow(row, pendingCompletion),
          // The round's normal day while it is postponed (#1185).
          ...(row.roundDue ? { roundDue: row.roundDue } : {}),
          doneToday: doneToday.get(row.id) ?? 0,
          ...(row.petId ? { todayTicks: ticksByChore.get(row.id) ?? [] } : {}),
        };
      });

      return { chores: formattedChores };
    }, 60);

    return NextResponse.json(data);
  } catch (error) {
    logError('Error fetching chores:', error);
    return NextResponse.json(
      { error: 'Failed to fetch chores' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/chores
 * Creates a new chore.
 *
 * REQUEST BODY:
 * {
 *   title: string (required)
 *   description?: string
 *   assignedTo?: string (user UUID)
 *   schedule: 'daily' | 'weekly' | 'monthly' | 'custom'
 *   scheduleDays?: number[] (for custom schedules, 0=Sun)
 *   points?: number (default: 0)
 *   requiresApproval?: boolean (default: true)
 *   createdBy?: string (user UUID)
 * }
 */
export async function POST(request: NextRequest) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  const roleCheck = requireRole(auth, 'canAssignChores');
  if (roleCheck) return roleCheck;

  const { rateLimitGuard } = await import('@/lib/cache/rateLimit');
  const limited = await rateLimitGuard(auth.userId, 'chores', 30, 60);
  if (limited) return limited;

  try {
    const body = await request.json();

    // Validate request body
    const validation = validateRequest(createChoreSchema, body);
    if (!validation.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: validation.error.issues },
        { status: 400 }
      );
    }

    // A reminder has no points or approval, and needs a time (#1109).
    const ruled = applyReminderRules(validation.data);
    if (!ruled.ok) {
      return NextResponse.json({ error: ruled.error }, { status: 400 });
    }

    const {
      kind,
      petId,
      title,
      description,
      category,
      assignedTo,
      frequency,
      customIntervalDays,
      startDay,
      pointValue,
      requiresApproval,
      createdBy,
      nextDue,
      nextDueTime,
      timesPerDay,
    } = ruled.data;

    // Insert the chore
    const [newChore] = await db
      .insert(chores)
      .values({
        title,
        description: description || null,
        category,
        assignedTo: assignedTo || null,
        frequency,
        customIntervalDays: customIntervalDays || null,
        startDay: startDay || null,
        pointValue: pointValue || 0,
        requiresApproval: requiresApproval ?? true,
        createdBy: createdBy || null,
        nextDue: nextDue || undefined,
        nextDueTime: nextDueTime ?? null,
        // More than once a day only means something for a daily chore (#1107).
        timesPerDay: frequency === 'daily' ? timesPerDay ?? 1 : 1,
        kind: kind ?? 'chore',
        petId: petId ?? null,
      })
      .returning();

    if (!newChore) {
      return NextResponse.json(
        { error: 'Failed to create chore' },
        { status: 500 }
      );
    }

    await invalidateEntity('chores');

    logActivity({
      userId: auth.userId,
      action: 'create',
      entityType: 'chore',
      entityId: newChore.id,
      summary: `Created chore: ${title.trim()}`,
    });

    return NextResponse.json(newChore, { status: 201 });
  } catch (error) {
    logError('Error creating chore:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { error: `Failed to create chore: ${errorMessage}` },
      { status: 500 }
    );
  }
}
