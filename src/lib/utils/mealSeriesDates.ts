/**
 * Repeating meals (#1572). A series is made ahead as date ranges are read;
 * this says which dates it covers in the next stretch.
 */

import { parseRule, toDate, toKey } from '@/lib/utils/taskRepeat';

/** Most iterator steps spent on one stretch. */
const MAX_STEPS = 20_000;

/**
 * The rule's dates after `afterKey` up to and including `throughKey`, counted
 * from `startKey` (the series' first meal, which is a date of the series even
 * when the rule's own days would skip it, as with an event). `ended` is true
 * once the rule has no dates left (COUNT or UNTIL reached), so the series
 * need not be read again. An unreadable rule gives no dates and ends.
 */
export function seriesDates(rule: string, startKey: string, afterKey: string, throughKey: string): { dates: string[]; ended: boolean } {
  const recur = parseRule(rule);
  if (!recur) return { dates: [], ended: true };
  const dates: string[] = [];
  const steps = recur.iterator(toDate(startKey));
  for (let next = steps.next(), walked = 0; next; next = steps.next(), walked++) {
    if (walked >= MAX_STEPS) return { dates, ended: false };
    const key = toKey(next);
    if (key > throughKey) return { dates, ended: false };
    if (key > afterKey) dates.push(key);
  }
  return { dates, ended: true };
}
