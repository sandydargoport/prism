import { db } from '@/lib/db/client';
import { chores } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import type { RoundChore } from '@/lib/services/choreRounds';

/** The fields postponing or skipping a round needs (#1185), or null. */
export async function loadRoundChore(id: string): Promise<RoundChore | null> {
  const [chore] = await db
    .select({
      id: chores.id,
      frequency: chores.frequency,
      customIntervalDays: chores.customIntervalDays,
      startDay: chores.startDay,
      nextDue: chores.nextDue,
      roundDue: chores.roundDue,
    })
    .from(chores)
    .where(eq(chores.id, id))
    .limit(1);
  return chore ? { ...chore, frequency: chore.frequency as RoundChore['frequency'] } : null;
}
