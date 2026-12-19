/**
 * The quiet lines on Today (#911): what is left to do, and a birthday nudge.
 * Pure, so the rules are tested without a screen.
 */

export interface ChoreLike {
  id: string;
  title: string;
  enabled: boolean;
  nextDue?: string | null;
  pendingApproval?: unknown;
  lastCompleted?: string | Date | null;
  assignedTo?: { id: string; name: string; color: string } | null;
}

/**
 * Chores left today: enabled, due today or earlier (no due date is due now,
 * #1329), and not already waiting for a parent. A done chore has moved its
 * next due date on, so it drops out.
 */
export function choresLeft<T extends ChoreLike>(chores: T[], todayKey: string): T[] {
  return chores.filter((c) => c.enabled && !c.pendingApproval && (!c.nextDue || c.nextDue.slice(0, 10) <= todayKey));
}

/**
 * Chores ticked today (#1004): the last tick fell on today's date key and the
 * next round is after today. Ticks are compared by the date key the caller
 * gives for them, so the household's zone decides what "today" is.
 */
export function choresDoneToday<T extends ChoreLike>(chores: T[], todayKey: string, keyOf: (d: Date) => string): T[] {
  return chores.filter((c) => {
    if (!c.enabled || c.pendingApproval || !c.lastCompleted) return false;
    if (!c.nextDue || c.nextDue.slice(0, 10) <= todayKey) return false;
    const at = new Date(c.lastCompleted);
    return !Number.isNaN(at.getTime()) && keyOf(at) === todayKey;
  });
}

export interface TaskLike {
  id: string;
  title: string;
  completed: boolean;
  dueDate?: string | null;
  assignedTo?: { id: string; name: string; color: string } | null;
}

/** Tasks due today or overdue, and not done (#1498). A task with no due date is never due. */
export function tasksDue<T extends TaskLike>(tasks: T[], todayKey: string): T[] {
  return tasks.filter((t) => !t.completed && !!t.dueDate && t.dueDate.slice(0, 10) <= todayKey);
}

export interface BirthdayLike {
  id: string;
  name: string;
  eventType: string;
  age: number | null;
  daysUntil: number;
  nextBirthday: string;
}

export const NUDGE = {
  /** How far ahead a birthday is offered. */
  daysAhead: 7,
  /** The card is due this many days before the day. */
  cardDaysBefore: 3,
  /** Not offered from this hour; back in the morning. */
  quietFromHour: 20,
} as const;

/** Which birthday, on which day: a put-off holds for this one and ends once it has passed. */
export const occasionOf = (b: Pick<BirthdayLike, 'id' | 'nextBirthday'>) => `${b.id}:${b.nextBirthday}`;

/**
 * What a screen keeps of a put-off: a one-way digest of the occasion, so the
 * browser's storage holds neither which birthday it was nor its day.
 * FNV-1a, 32 bits: plenty to tell a household's birthdays apart.
 */
export function encodePutOff(occasion: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < occasion.length; i++) {
    h ^= occasion.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export interface Nudge {
  birthdayId: string;
  name: string;
  age: number | null;
  /** Days until the birthday. */
  daysUntil: number;
  /** Days from today until the card should be in the mail (at least 1). */
  mailInDays: number;
}

/**
 * The one birthday to nudge about: the nearest within a week that has not been
 * put off, while there is still time to mail a card (two days or more), and
 * not in the evening.
 */
export function birthdayNudge(
  birthdays: BirthdayLike[],
  opts: { hour: number; putOff: (b: BirthdayLike) => boolean },
): Nudge | null {
  if (opts.hour >= NUDGE.quietFromHour) return null;
  const next = birthdays
    .filter((b) => b.eventType === 'birthday' && b.daysUntil >= 2 && b.daysUntil <= NUDGE.daysAhead && !opts.putOff(b))
    .sort((a, b) => a.daysUntil - b.daysUntil)[0];
  if (!next) return null;
  return {
    birthdayId: next.id,
    name: next.name,
    age: next.age,
    daysUntil: next.daysUntil,
    mailInDays: Math.max(1, next.daysUntil - NUDGE.cardDaysBefore),
  };
}
