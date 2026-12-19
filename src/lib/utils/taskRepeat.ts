/**
 * Repeating tasks (#1495). A task stores an RRULE, as a repeating event does,
 * and is one task at a time: ticking it makes the next one. This says when
 * the next one is due.
 */

import ICAL from 'ical.js';

export function parseRule(rule: string): ICAL.Recur | null {
  try {
    const recur = ICAL.Recur.fromString(rule.trim().replace(/^RRULE:/i, ''));
    return recur.freq ? recur : null;
  } catch {
    return null;
  }
}

export function toKey(time: ICAL.Time): string {
  return `${String(time.year).padStart(4, '0')}-${String(time.month).padStart(2, '0')}-${String(time.day).padStart(2, '0')}`;
}

export function toDate(key: string): ICAL.Time {
  const [year, month, day] = key.split('-').map(Number) as [number, number, number];
  return ICAL.Time.fromData({ year, month, day, isDate: true });
}

/** Most iterator steps spent finding the next date. */
const MAX_STEPS = 5_000;

/**
 * The next task of a repeating one done on `todayKey`: the rule's first date
 * after both the task's due date and today, so a late tick does not leave the
 * next one overdue at once. The rule is counted from the due date (today when
 * there is none). A COUNT is carried down by the dates used, so "4 times"
 * makes four tasks in all. Null when the rule cannot be read or has ended.
 */
export function nextRepeat(rule: string, dueKey: string | null | undefined, todayKey: string): { dueDate: string; rule: string } | null {
  const recur = parseRule(rule);
  if (!recur) return null;
  const start = (dueKey ?? todayKey).slice(0, 10);
  const after = start > todayKey ? start : todayKey;

  const steps = recur.iterator(toDate(start));
  let used = 0;
  for (let next = steps.next(), walked = 0; next && walked < MAX_STEPS; next = steps.next(), walked++) {
    used++;
    const key = toKey(next);
    if (key <= after) continue;
    let nextRule = rule.trim().replace(/^RRULE:/i, '');
    if (recur.count) {
      const left = recur.count - used + 1;
      if (left < 1) return null;
      nextRule = nextRule.replace(/COUNT=\d+/i, `COUNT=${left}`);
    }
    return { dueDate: key, rule: nextRule };
  }
  return null;
}

/**
 * A task's repeat as sent to the API: a readable RRULE (stored without its
 * `RRULE:` prefix), null or '' for none. Undefined when the value is not one.
 */
export function readRepeatInput(value: unknown): string | null | undefined {
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 500) return undefined;
  const rule = value.trim().replace(/^RRULE:/i, '');
  return parseRule(rule) ? rule : undefined;
}
