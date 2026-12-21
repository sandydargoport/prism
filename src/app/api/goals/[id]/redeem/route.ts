import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, requireRole } from '@/lib/auth';
import { db } from '@/lib/db/client';
import { goals, goalRedemptions, users } from '@/lib/db/schema';
import { and, eq } from 'drizzle-orm';
import { isGoalForChild } from '@/lib/utils/pointWaterfall';
import { invalidateEntity } from '@/lib/cache/cacheKeys';
import { logError } from '@/lib/utils/logError';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/goals/[id]/redeem  { userId }
 *
 * One child redeems a one-time goal (#1611): its points are spent for that
 * child only, and the goal starts again for them. Other children keep theirs.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth();
  if (auth instanceof NextResponse) return auth;

  const forbidden = requireRole(auth, 'canManageGoals');
  if (forbidden) return forbidden;

  try {
    const { id: goalId } = await params;
    const body = await request.json().catch(() => ({}));
    const userId = typeof body?.userId === 'string' ? body.userId : null;
    if (!userId) {
      return NextResponse.json({ error: 'Choose the child who is redeeming it' }, { status: 400 });
    }

    const [goal] = await db.select().from(goals).where(eq(goals.id, goalId));
    if (!goal) {
      return NextResponse.json({ error: 'Goal not found' }, { status: 404 });
    }
    if (goal.recurring) {
      return NextResponse.json({ error: 'A repeating goal starts again by itself' }, { status: 400 });
    }
    const [child] = await db.select({ id: users.id }).from(users)
      .where(and(eq(users.id, userId), eq(users.role, 'child')));
    if (!child || !isGoalForChild(goal, child.id)) {
      return NextResponse.json({ error: 'This goal is not for that child' }, { status: 400 });
    }

    await db.insert(goalRedemptions).values({ goalId, userId, points: goal.pointCost });

    await invalidateEntity('goals');
    await invalidateEntity('points');

    return NextResponse.json({
      message: `Goal "${goal.name}" redeemed.`,
    });
  } catch (error) {
    logError('Error redeeming goal:', error);
    return NextResponse.json({ error: 'Failed to redeem goal' }, { status: 500 });
  }
}
