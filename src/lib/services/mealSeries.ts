/**
 * Repeating meals (#1572). A series is made into ordinary meals ahead of the
 * dates being read: every reader of meals calls `makeSeriesMealsThrough`
 * with the last date it shows, so the planner, the widget, Today and voice
 * all see a repeating meal without knowing about series.
 */

import { addDays, format, getDay, parseISO, subDays } from 'date-fns';
import { and, eq, gte, lt } from 'drizzle-orm';
import { db } from '@/lib/db/client';
import { meals, mealSeries, type MealSeriesTemplate } from '@/lib/db/schema';
import { DAYS_OF_WEEK } from '@/lib/constants/days';
import { seriesDates } from '@/lib/utils/mealSeriesDates';
import { invalidateEntity } from '@/lib/cache/cacheKeys';

/** A series with no dates left is parked here, past any date read. */
export const ENDED = '9999-12-31';

/** No reader makes meals more than this many days past today. */
const MAX_AHEAD_DAYS = 400;

/** How far a new series is made at once, so the next weeks show it straight away. */
const FIRST_STRETCH_DAYS = 8 * 7;

function key(date: Date): string {
  return format(date, 'yyyy-MM-dd');
}

/** The meal row for one date of a series. weekOf is that date's Sunday, which mealDate() maps back to the date. */
function mealRow(seriesId: string, template: MealSeriesTemplate, dateKey: string, createdBy: string | null) {
  const date = parseISO(dateKey);
  return {
    ...template,
    dayOfWeek: DAYS_OF_WEEK[getDay(date)] as (typeof meals.$inferInsert)['dayOfWeek'],
    weekOf: key(subDays(date, getDay(date))),
    date: dateKey,
    source: 'internal',
    seriesId,
    createdBy,
  };
}

/** A foreign-key violation (Postgres 23503), as raised or as a query error's cause. */
function isMissingSeries(error: unknown): boolean {
  const code = (e: unknown) => (e && typeof e === 'object' && 'code' in e ? (e as { code: unknown }).code : undefined);
  return code(error) === '23503' || code((error as { cause?: unknown } | null)?.cause) === '23503';
}

/**
 * Makes each series' meals through `throughKey`. A series is claimed by
 * moving its made_through forward only if nobody else has, so two readers at
 * once do not make a date twice. Returns how many meals were made.
 */
export async function makeSeriesMealsThrough(throughKey: string, today: Date = new Date()): Promise<number> {
  const cap = key(addDays(today, MAX_AHEAD_DAYS));
  const through = throughKey > cap ? cap : throughKey;
  const due = await db.select().from(mealSeries).where(lt(mealSeries.madeThrough, through));
  let made = 0;
  for (const series of due) {
    const { dates, ended } = seriesDates(series.rule, series.startDate, series.madeThrough, through);
    const claimed = await db.update(mealSeries)
      .set({ madeThrough: ended ? ENDED : through })
      .where(and(eq(mealSeries.id, series.id), eq(mealSeries.madeThrough, series.madeThrough)))
      .returning({ id: mealSeries.id });
    if (claimed.length === 0 || dates.length === 0) continue;
    try {
      await db.insert(meals).values(dates.map((d) => mealRow(series.id, series.template, d, series.createdBy)));
    } catch (error) {
      // The series was deleted between the claim and the insert: nothing to
      // make, and the meals being read must still come back.
      if (isMissingSeries(error)) continue;
      throw error;
    }
    made += dates.length;
  }
  if (made > 0) await invalidateEntity('meals');
  return made;
}

/** Starts a series on `startKey` and makes its first weeks. */
export async function createMealSeries(input: {
  rule: string;
  startKey: string;
  template: MealSeriesTemplate;
  createdBy: string | null;
}): Promise<string> {
  const [series] = await db.insert(mealSeries).values({
    rule: input.rule,
    startDate: input.startKey,
    madeThrough: key(subDays(parseISO(input.startKey), 1)),
    template: input.template,
    createdBy: input.createdBy,
  }).returning({ id: mealSeries.id });
  if (!series) throw new Error('Failed to create meal series');
  const firstStretch = key(addDays(parseISO(input.startKey), FIRST_STRETCH_DAYS));
  const { dates, ended } = seriesDates(input.rule, input.startKey, key(subDays(parseISO(input.startKey), 1)), firstStretch);
  await db.update(mealSeries).set({ madeThrough: ended ? ENDED : firstStretch }).where(eq(mealSeries.id, series.id));
  if (dates.length > 0) {
    await db.insert(meals).values(dates.map((d) => mealRow(series.id, input.template, d, input.createdBy)));
  }
  await invalidateEntity('meals');
  return series.id;
}

/**
 * Ends a series from `fromKey` on: its meals on and after that date go, the
 * earlier ones stay as ordinary meals, and no more are made.
 */
export async function endMealSeriesFrom(seriesId: string, fromKey: string): Promise<number> {
  const gone = await db.transaction(async (tx) => {
    const removed = await tx.delete(meals)
      .where(and(eq(meals.seriesId, seriesId), gte(meals.date, fromKey)))
      .returning({ id: meals.id });
    await tx.delete(mealSeries).where(eq(mealSeries.id, seriesId));
    return removed.length;
  });
  await invalidateEntity('meals');
  return gone;
}

