/**
 * Postponing and skipping a chore's round (#1185).
 *
 * A postpone moves the waiting round a day or a week later. A skip lets the
 * round go: no points, nothing done in History, and the next round comes on
 * its normal day. Either way the chore keeps its usual repeat: the round's
 * normal day is kept in `chores.round_due`, and the round after it is counted
 * from there (see nextRoundAfter in choreCompletion.ts). Each is recorded in
 * `chore_round_events` with who did it, null when it was the wall itself.
 */
import { db } from '@/lib/db/client';
import { chores, choreRoundEvents } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { addDaysToKey } from '@/lib/utils/zonedDate';
import { invalidateEntity } from '@/lib/cache/cacheKeys';
import { nextRoundAfter } from '@/lib/services/choreCompletion';
import type { ChoreFrequency } from '@/lib/utils/calculateNextDue';

export type RoundChore = {
  id: string;
  frequency: ChoreFrequency;
  customIntervalDays: number | null;
  startDay: string | null;
  nextDue: string | null;
  roundDue: string | null;
};

export const POSTPONE_DAYS = { day: 1, week: 7 } as const;
export type PostponeBy = keyof typeof POSTPONE_DAYS;

/** The day the waiting round is due: never done means due today. */
const dueOf = (chore: RoundChore, today: string) => chore.nextDue?.slice(0, 10) ?? today;

/**
 * The round's new day: a day or a week after it was due, or after today when
 * it is already late, so a postponed round is never left in the past.
 */
export function postponedDue(chore: RoundChore, by: PostponeBy, today: string): string {
  const due = dueOf(chore, today);
  return addDaysToKey(due > today ? due : today, POSTPONE_DAYS[by]);
}

/** The day the round after a skipped one is due. */
export function dueAfterSkip(chore: RoundChore, today: string): string {
  return nextRoundAfter(chore, chore.roundDue ?? dueOf(chore, today), today);
}

async function record(
  chore: RoundChore,
  action: 'postponed' | 'skipped',
  byUser: string | null,
  today: string,
  set: { nextDue: string; roundDue: string | null },
): Promise<{ nextDue: string }> {
  await db.transaction(async (tx) => {
    await tx.update(chores).set({ ...set, updatedAt: new Date() }).where(eq(chores.id, chore.id));
    await tx.insert(choreRoundEvents).values({
      choreId: chore.id,
      action,
      byUser,
      dueWas: dueOf(chore, today),
      dueNow: set.nextDue,
    });
  });
  await invalidateEntity('chores');
  return { nextDue: set.nextDue };
}

export function postponeRound(chore: RoundChore, by: PostponeBy, byUser: string | null, today: string) {
  return record(chore, 'postponed', byUser, today, {
    nextDue: postponedDue(chore, by, today),
    // Postponed again, the round keeps the normal day it had the first time.
    roundDue: chore.roundDue ?? dueOf(chore, today),
  });
}

export function skipRound(chore: RoundChore, byUser: string | null, today: string) {
  return record(chore, 'skipped', byUser, today, { nextDue: dueAfterSkip(chore, today), roundDue: null });
}
