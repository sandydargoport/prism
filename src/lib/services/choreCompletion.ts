/**
 * Recording a chore completion, shared by every path that creates one: the
 * app's complete route and the voice API.
 *
 * APPROVAL RULE:
 * A completion is approved at the moment it is recorded, with the person
 * acting recorded as the approver, when that person can approve chores or the
 * chore is not flagged requiresApproval. A completion of a flagged chore by
 * anyone else is created pending and waits for a parent on
 * POST /api/chores/[id]/approve.
 *
 * Points are always recorded on the completion (`pointsAwarded`), approved or
 * not. Points and goal totals count only approved completions, so a pending
 * completion adds nothing until it is approved, and approving it keeps the
 * points it was recorded with.
 */

import { db } from '@/lib/db/client';
import { chores, choreCompletions } from '@/lib/db/schema';
import { and, count, eq, gte, isNotNull, isNull, lt } from 'drizzle-orm';
import { requireRole, type AuthResult } from '@/lib/auth';
import { calculateNextDue, type ChoreFrequency } from '@/lib/utils/calculateNextDue';
import { getHouseholdTimezone } from '@/lib/householdTimezone';
import { serverNow } from '@/lib/utils/serverNow';
import { dayWindowUtc, todayKey } from '@/lib/utils/zonedDate';
import { invalidateEntity } from '@/lib/cache/cacheKeys';
import { logActivity } from '@/lib/services/auditLog';

/** The chore fields a completion needs. */
export type CompletableChore = {
  id: string;
  title: string;
  pointValue: number;
  frequency: ChoreFrequency;
  customIntervalDays: number | null;
  startDay: string | null;
  /** Ticks a daily chore needs each day (#1107); 1 when absent. */
  timesPerDay?: number | null;
  /** The waiting round's normal due day while it is postponed (#1185). */
  roundDue?: string | null;
};

/** Something that can run a select: the database or a transaction. */
type Reader = Pick<typeof db, 'select'>;

/**
 * The chore's due date once a tick is approved. A daily chore done more than
 * once a day (#1107) stays due today until it has that many approved ticks
 * today, in the household's time zone; anything else moves on from today as
 * before. Call it after the tick is approved, inside the same transaction, so
 * the count includes it.
 */
export async function dueAfterApprovedTick(
  reader: Reader,
  chore: CompletableChore,
  today: string,
  timeZone: string,
): Promise<string> {
  const times = chore.frequency === 'daily' ? Math.max(1, chore.timesPerDay ?? 1) : 1;
  if (times > 1) {
    const { start, end } = dayWindowUtc(today, timeZone);
    const [row] = await reader
      .select({ n: count() })
      .from(choreCompletions)
      .where(and(
        eq(choreCompletions.choreId, chore.id),
        isNotNull(choreCompletions.approvedBy),
        gte(choreCompletions.completedAt, start),
        lt(choreCompletions.completedAt, end),
      ));
    if ((row?.n ?? 0) < times) return today;
  }
  return chore.roundDue
    ? nextRoundAfter(chore, chore.roundDue, today)
    : calculateNextDue(chore.frequency, chore.customIntervalDays, chore.startDay, today);
}

/**
 * The chore's schedule once a tick is approved: its next due day, and its
 * postponed round's normal day, kept only while that round is still due.
 */
export async function scheduleAfterApprovedTick(
  reader: Reader,
  chore: CompletableChore,
  today: string,
  timeZone: string,
): Promise<{ nextDue: string; roundDue: string | null }> {
  const nextDue = await dueAfterApprovedTick(reader, chore, today, timeZone);
  return { nextDue, roundDue: nextDue > today ? null : chore.roundDue ?? null };
}

/**
 * The round after the one normally due on `anchor` (#1185): the first day
 * the chore's repeat gives after both `anchor` and `today`. A postponed or
 * skipped round so leaves the repeat where it was: a weekly chore normally
 * due Monday, done on Tuesday, is next due the Monday after.
 */
export function nextRoundAfter(
  chore: Pick<CompletableChore, 'frequency' | 'customIntervalDays' | 'startDay'>,
  anchor: string,
  today: string,
): string {
  let next = calculateNextDue(chore.frequency, chore.customIntervalDays, chore.startDay, anchor);
  // A round is at least a day, so a year of steps is more than any postpone needs.
  for (let i = 0; next <= today && i < 366; i++) {
    next = calculateNextDue(chore.frequency, chore.customIntervalDays, chore.startDay, next);
  }
  return next;
}

/**
 * Whether an authenticated caller can approve chores. This is the same check
 * the approve route makes, so a caller self-approves on completion exactly
 * when it could approve afterwards. API tokens are judged by their scopes, not
 * the 'parent' role every token carries: a voice-scoped token cannot approve.
 */
export function callerCanApproveChores(auth: AuthResult): boolean {
  return requireRole(auth, 'canApproveChores') === null;
}

/**
 * The approver for a new completion: the actor when they can approve chores
 * or the chore does not require approval, otherwise null (pending).
 */
export function approverForNewCompletion(actor: {
  userId: string;
  canApprove: boolean;
  requiresApproval: boolean;
}): string | null {
  return actor.canApprove || !actor.requiresApproval ? actor.userId : null;
}

/** A pending (unapproved) completion for a chore, if there is one. */
export async function findPendingCompletion(
  choreId: string,
): Promise<{ id: string; completedBy: string } | undefined> {
  const [pending] = await db
    .select({ id: choreCompletions.id, completedBy: choreCompletions.completedBy })
    .from(choreCompletions)
    .where(and(eq(choreCompletions.choreId, choreId), isNull(choreCompletions.approvedBy)));
  return pending;
}

/**
 * Insert a completion and, when it is approved, move the chore's schedule on
 * from the household's today. Invalidates the chore caches and writes the
 * audit entry.
 */
export async function recordChoreCompletion(params: {
  chore: CompletableChore;
  completedBy: string;
  /** From approverForNewCompletion(); null creates a pending completion. */
  approvedBy: string | null;
  /** The authenticated user, for the audit log. */
  actorUserId: string;
  photoUrl?: string | null;
  notes?: string | null;
}) {
  const { chore, completedBy, approvedBy, actorUserId } = params;
  const approved = approvedBy !== null;
  const now = serverNow();
  const timeZone = await getHouseholdTimezone();
  const today = todayKey(timeZone, now);

  const completion = await db.transaction(async (tx) => {
    const [comp] = await tx
      .insert(choreCompletions)
      .values({
        choreId: chore.id,
        completedBy,
        completedAt: now,
        photoUrl: params.photoUrl || null,
        notes: params.notes || null,
        pointsAwarded: chore.pointValue,
        approvedBy,
        approvedAt: approved ? now : null,
      })
      .returning();

    if (!comp) throw new Error('Failed to create completion record');

    // A pending completion leaves the schedule alone; the approve route moves
    // it on when a parent approves.
    if (approved) {
      await tx
        .update(chores)
        .set({
          lastCompleted: comp.completedAt,
          ...(await scheduleAfterApprovedTick(tx, chore, today, timeZone)),
          updatedAt: now,
        })
        .where(eq(chores.id, chore.id));
    }

    return comp;
  });

  await invalidateEntity('chores');

  logActivity({
    userId: actorUserId,
    action: 'complete',
    entityType: 'chore',
    entityId: chore.id,
    summary: `Completed chore: ${chore.title}`,
  });

  return completion;
}

/**
 * A chore already done for this period (#984): its next due date is after
 * today. A completion then would award its points again and push the next
 * due date further on, so routes refuse it. A chore never done (no next due
 * date) is always due.
 */
export function choreNotDueYet(nextDue: string | Date | null | undefined, today: string): boolean {
  if (!nextDue) return false;
  const key = typeof nextDue === 'string' ? nextDue.slice(0, 10) : nextDue.toISOString().slice(0, 10);
  return key > today;
}
