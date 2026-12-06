/**
 * POST /api/chores/[id]/skip
 *
 * Lets the chore's waiting round go (#1185): it earns no points and is not
 * done in History, and the next round comes on its normal day. Only someone
 * who can approve chores (a parent, with their PIN) can skip.
 */
import { NextResponse } from 'next/server';
import { requireAuth, requireRole } from '@/lib/auth';
import { getHouseholdTimezone } from '@/lib/householdTimezone';
import { todayKey } from '@/lib/utils/zonedDate';
import { logError } from '@/lib/utils/logError';
import { loadRoundChore } from '@/lib/services/loadRoundChore';
import { skipRound } from '@/lib/services/choreRounds';

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;
  const forbidden = requireRole(auth, 'canApproveChores');
  if (forbidden) return forbidden;

  try {
    const { id } = await params;
    const chore = await loadRoundChore(id);
    if (!chore) return NextResponse.json({ error: 'Chore not found' }, { status: 404 });

    const today = todayKey(await getHouseholdTimezone());
    return NextResponse.json(await skipRound(chore, auth.userId, today));
  } catch (error) {
    logError('Error skipping chore round:', error);
    return NextResponse.json({ error: 'Failed to skip chore' }, { status: 500 });
  }
}
