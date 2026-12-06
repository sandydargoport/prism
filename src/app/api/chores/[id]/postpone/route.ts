/**
 * POST /api/chores/[id]/postpone  { by: 'day' | 'week' }
 *
 * Moves the chore's waiting round a day or a week later (#1185). The chore
 * keeps its usual repeat: the round after this one is due on its normal day.
 * Anyone who can tick the chore can postpone it, the wall included when the
 * PIN setting is off.
 */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireEverydayAuth, logWallChange } from '@/lib/auth/everydayAuth';
import { rateLimitGuard } from '@/lib/cache/rateLimit';
import { getHouseholdTimezone } from '@/lib/householdTimezone';
import { todayKey } from '@/lib/utils/zonedDate';
import { logError } from '@/lib/utils/logError';
import { loadRoundChore } from '@/lib/services/loadRoundChore';
import { postponeRound } from '@/lib/services/choreRounds';

const bodySchema = z.object({ by: z.enum(['day', 'week']) });

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireEverydayAuth('chore-postpone');
  if (auth instanceof NextResponse) return auth;

  const limited = await rateLimitGuard(auth.userId, 'chore-postpone', 20, 60);
  if (limited) return limited;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'by must be day or week' }, { status: 400 });

  try {
    const { id } = await params;
    const chore = await loadRoundChore(id);
    if (!chore) return NextResponse.json({ error: 'Chore not found' }, { status: 404 });

    const today = todayKey(await getHouseholdTimezone());
    const result = await postponeRound(chore, parsed.data.by, auth.wall ? null : auth.userId, today);
    if (auth.wall) await logWallChange('chore-postpone', 'chore', id, `Postponed a chore by a ${parsed.data.by} on the wall without a PIN`);
    return NextResponse.json(result);
  } catch (error) {
    logError('Error postponing chore:', error);
    return NextResponse.json({ error: 'Failed to postpone chore' }, { status: 500 });
  }
}
