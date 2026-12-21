import {
  startOfMonthKey,
  startOfWeekKey,
  startOfYearKey,
  todayKey,
  zonedWallTimeToUtc,
} from './zonedDate';

interface GoalDef {
  id: string;
  pointCost: number;
  priority: number;
  recurring: boolean;
  recurrencePeriod?: 'weekly' | 'monthly' | 'yearly' | null;
  lastResetAt: Date;
  /** The children whose points fill it (#1288); null or empty means every child. */
  childIds?: string[] | null;
}

/** Whether a goal is filled by this child's points (#1288). */
export function isGoalForChild(goal: { childIds?: string[] | null }, childId: string): boolean {
  return !goal.childIds?.length || goal.childIds.includes(childId);
}

/** The goals this child's points fill, in their order. */
export function goalsForChild<G extends { childIds?: string[] | null }>(goals: G[], childId: string): G[] {
  return goals.filter((g) => isGoalForChild(g, childId));
}

interface Completion {
  pointsAwarded: number | null;
  completedAt: Date;
}

export interface GoalProgress {
  goalId: string;
  allocated: number;
  achieved: boolean;
}

export interface WaterfallResult {
  goals: GoalProgress[];
  /** Times the child reached each goal (#1612). */
  history: Record<string, number>;
  weeklyEarned: number;
  monthlyEarned: number;
  yearlyEarned: number;
}

function periodStartKey(dateKey: string, period: 'weekly' | 'monthly' | 'yearly', weekStartsOn: 0 | 1): string {
  switch (period) {
    case 'weekly': return startOfWeekKey(dateKey, weekStartsOn);
    case 'monthly': return startOfMonthKey(dateKey);
    case 'yearly': return startOfYearKey(dateKey);
  }
}

export interface PeriodStarts {
  /** Date key of the first day of the current week. */
  weekKey: string;
  week: Date;
  month: Date;
  year: Date;
}

/**
 * The instants the current week, month and year began in `timeZone`: the
 * household's midnight, not the server's. Points earned at 20:00 on a
 * Saturday in Chicago belong to that week, though it is already Sunday UTC.
 */
export function currentPeriodStarts(now: Date, weekStartsOn: 0 | 1, timeZone: string): PeriodStarts {
  const today = todayKey(timeZone, now);
  const midnight = (key: string) => zonedWallTimeToUtc(key, '00:00', timeZone);
  const weekKey = startOfWeekKey(today, weekStartsOn);
  return {
    weekKey,
    week: midnight(weekKey),
    month: midnight(startOfMonthKey(today)),
    year: midnight(startOfYearKey(today)),
  };
}

/** Points a child spent redeeming a one-time goal (#1611). */
export interface Redemption {
  goalId: string;
  points: number;
  redeemedAt: Date;
}

/**
 * Compute the point waterfall for a single child (#1611).
 *
 * 1. Repeating goals, in order, take points earned in their own period. The
 *    current period shows its progress. A past period the goal reached spent
 *    its cost; a past period it did not reach spent nothing, so those points
 *    stay the child's.
 * 2. Redeeming spends the goal's cost from points earned before then.
 * 3. What is left fills the one-time goals in order, oldest points first. A
 *    goal the child redeemed fills only from points earned after its last
 *    redemption, so it starts again at 0 and older points move on down.
 *
 * `history` counts, per goal, the times the child reached it: periods reached
 * for a repeating goal, redemptions for a one-time goal.
 *
 * Weeks, months and years are the household's, in `timeZone`.
 */
export function computeWaterfall(
  goals: GoalDef[],
  completions: Completion[],
  now: Date,
  weekStartsOn: 0 | 1,
  timeZone: string,
  redemptions: Redemption[] = [],
): WaterfallResult {
  const sorted = [...goals].sort((a, b) => a.priority - b.priority);

  const { week: weekStart, month: monthStart, year: yearStart } =
    currentPeriodStarts(now, weekStartsOn, timeZone);

  let weeklyEarned = 0;
  let monthlyEarned = 0;
  let yearlyEarned = 0;
  for (const c of completions) {
    const pts = c.pointsAwarded ?? 0;
    if (c.completedAt >= weekStart) weeklyEarned += pts;
    if (c.completedAt >= monthStart) monthlyEarned += pts;
    if (c.completedAt >= yearStart) yearlyEarned += pts;
  }

  // Each earning, oldest first, with what is still unspent of it.
  const earned = completions
    .filter((c) => (c.pointsAwarded ?? 0) > 0)
    .map((c) => ({ day: todayKey(timeZone, c.completedAt), left: c.pointsAwarded ?? 0, at: c.completedAt.getTime() }))
    .sort((a, b) => a.at - b.at);
  const today = todayKey(timeZone, now);

  const progress = new Map<string, GoalProgress>();
  const history: Record<string, number> = {};

  for (const goal of sorted) {
    if (!goal.recurring) continue;
    const period = goal.recurrencePeriod ?? 'weekly';
    const current = periodStartKey(today, period, weekStartsOn);
    const byPeriod = new Map<string, typeof earned>();
    for (const e of earned) {
      const key = periodStartKey(e.day, period, weekStartsOn);
      if (!byPeriod.has(key)) byPeriod.set(key, []);
      byPeriod.get(key)!.push(e);
    }
    let reached = 0;
    let allocated = 0;
    for (const [key, items] of byPeriod) {
      const available = items.reduce((n, e) => n + e.left, 0);
      const isCurrent = key === current;
      if (!isCurrent && available < goal.pointCost) continue; // missed: spends nothing
      let take = Math.min(available, goal.pointCost);
      if (isCurrent) allocated = take;
      if (take >= goal.pointCost) reached++;
      for (const e of items) {
        const t = Math.min(e.left, take);
        e.left -= t;
        take -= t;
        if (take <= 0) break;
      }
    }
    history[goal.id] = reached;
    progress.set(goal.id, { goalId: goal.id, allocated, achieved: allocated >= goal.pointCost });
  }

  // Each redemption spends its cost from the oldest points earned before it.
  for (const r of [...redemptions].sort((x, y) => x.redeemedAt.getTime() - y.redeemedAt.getTime())) {
    let due = Math.max(0, r.points);
    for (const e of earned) {
      if (due <= 0 || e.at > r.redeemedAt.getTime()) break;
      const t = Math.min(e.left, due);
      e.left -= t;
      due -= t;
    }
  }

  for (const goal of sorted) {
    if (goal.recurring) continue;
    const mine = redemptions.filter((r) => r.goalId === goal.id);
    const since = Math.max(-Infinity, ...mine.map((r) => r.redeemedAt.getTime()));
    let take = 0;
    for (const e of earned) {
      if (take >= goal.pointCost) break;
      if (e.at <= since) continue;
      const t = Math.min(e.left, goal.pointCost - take);
      e.left -= t;
      take += t;
    }
    history[goal.id] = mine.length;
    progress.set(goal.id, { goalId: goal.id, allocated: take, achieved: take >= goal.pointCost });
  }

  return {
    goals: sorted.map((g) => progress.get(g.id)!),
    history,
    weeklyEarned,
    monthlyEarned,
    yearlyEarned,
  };
}

/**
 * Get the period start string for a goal (used for achievement records): a
 * date key in the household zone.
 */
export function getGoalPeriodKey(goal: GoalDef, now: Date, weekStartsOn: 0 | 1, timeZone: string): string {
  if (goal.recurring && goal.recurrencePeriod) {
    return periodStartKey(todayKey(timeZone, now), goal.recurrencePeriod, weekStartsOn);
  }
  return todayKey(timeZone, goal.lastResetAt);
}
