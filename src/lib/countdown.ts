/**
 * The Countdown widget's arithmetic (#1231): whole days until or since a date,
 * counted in the household time zone with each day starting at local
 * midnight, and hours and minutes when the moment is less than a day away.
 */
import {
  calendarDaysBetween,
  floatingUtcToDateKey,
  parseDateOnly,
  todayKey,
  wallTimeAt,
  zonedWallTimeToUtc,
} from '@/lib/utils/zonedDate';
import type { CalendarEvent } from '@/types/calendar';

/** What the widget stores in its layout settings. */
export interface CountdownSettings {
  /** The words beside the number, e.g. "Vacation". */
  label?: string;
  /** The date, as YYYY-MM-DD in the household zone. */
  date?: string;
  /** Optional time of day, HH:mm. Without one the moment is the day's start. */
  time?: string;
  /** Show hours and minutes when the moment is under a day away. */
  showTime?: boolean;
  /** A calendar event the date came from; followed if it moves. */
  eventId?: string;
  /** More dates the same widget counts to (#1594), shown as rows, nearest first. */
  more?: CountdownDate[];
}

/** One more date in a Countdown: the date fields of its settings. */
export type CountdownDate = Pick<CountdownSettings, 'label' | 'date' | 'time' | 'eventId'>;

export type CountdownResult =
  | { kind: 'none' }
  | { kind: 'today'; label: string }
  | { kind: 'days'; direction: 'until' | 'since'; days: number; label: string }
  | { kind: 'time'; direction: 'until' | 'since'; hours: number; minutes: number; label: string };

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function readDate(r: Record<string, unknown>): CountdownDate {
  const date = typeof r.date === 'string' ? parseDateOnly(r.date) : null;
  return {
    label: typeof r.label === 'string' ? r.label : undefined,
    date: date ?? undefined,
    time: typeof r.time === 'string' && TIME_RE.test(r.time) ? r.time : undefined,
    eventId: typeof r.eventId === 'string' ? r.eventId : undefined,
  };
}

/** Reads stored settings, dropping anything malformed. */
export function readCountdownSettings(raw: unknown): CountdownSettings {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const more = Array.isArray(r.more)
    ? r.more.filter((m): m is Record<string, unknown> => !!m && typeof m === 'object').map(readDate)
    : [];
  return { ...readDate(r), showTime: r.showTime === true, ...(more.length ? { more } : {}) };
}

/** Whether a Countdown already counts to something. */
export function hasCountdownDate(s: CountdownDate): boolean {
  return !!(s.date || s.eventId);
}

/** The date (and time, for a timed event) an event starts, in `timeZone`. */
export function eventTarget(event: Pick<CalendarEvent, 'startTime' | 'allDay'>, timeZone: string): { date: string; time?: string } {
  const start = new Date(event.startTime);
  // All-day events are floating: UTC midnight of their calendar date.
  if (event.allDay) return { date: floatingUtcToDateKey(start) };
  return { date: todayKey(timeZone, start), time: wallTimeAt(timeZone, start) };
}

/**
 * Where the count stands at `now`. A picked event that is among `events`
 * wins over the stored date, so a moved event is followed.
 */
export function computeCountdown(
  settings: CountdownSettings,
  now: Date,
  timeZone: string,
  events?: Pick<CalendarEvent, 'id' | 'startTime' | 'allDay' | 'title'>[],
): CountdownResult {
  const event = settings.eventId ? events?.find((e) => e.id === settings.eventId) : undefined;
  const target = event ? eventTarget(event, timeZone) : settings.date ? { date: settings.date, time: settings.time } : null;
  if (!target) return { kind: 'none' };
  const label = (settings.label?.trim() || event?.title || '').trim();

  if (settings.showTime && target.time) {
    const at = zonedWallTimeToUtc(target.date, target.time, timeZone).getTime();
    const diff = at - now.getTime();
    if (Math.abs(diff) < 24 * 60 * 60 * 1000) {
      const totalMinutes = Math.floor(Math.abs(diff) / 60_000);
      return {
        kind: 'time',
        direction: diff >= 0 ? 'until' : 'since',
        hours: Math.floor(totalMinutes / 60),
        minutes: totalMinutes % 60,
        label,
      };
    }
  }

  const days = calendarDaysBetween(todayKey(timeZone, now), target.date);
  if (days === 0) return { kind: 'today', label };
  return { kind: 'days', direction: days > 0 ? 'until' : 'since', days: Math.abs(days), label };
}

/** The amount alone: "12 days", "1 day", "3 h 5 min", "40 min". */
export function countdownAmount(r: CountdownResult): string {
  if (r.kind === 'days') return `${r.days} ${r.days === 1 ? 'day' : 'days'}`;
  if (r.kind === 'time') return r.hours > 0 ? `${r.hours} h ${r.minutes} min` : `${r.minutes} min`;
  return '';
}

/** The count as one sentence: "Vacation in 12 days", "3 days since Haircut". */
export function countdownSentence(r: CountdownResult): string {
  if (r.kind === 'none') return 'No date set';
  if (r.kind === 'today') return r.label ? `${r.label} is today` : 'Today';
  const amount = countdownAmount(r);
  if (r.direction === 'until') return r.label ? `${r.label} in ${amount}` : `In ${amount}`;
  return r.label ? `${amount} since ${r.label}` : `${amount} ago`;
}

/** How far away a result is, for ordering: upcoming before past, nearest first. */
function nearness(r: CountdownResult): number {
  if (r.kind === 'today') return 0;
  if (r.kind === 'time') return (r.direction === 'until' ? 0 : 1e6) + r.hours * 60 + r.minutes;
  if (r.kind === 'days') return (r.direction === 'until' ? 0 : 1e6) + r.days * 1440;
  return Infinity;
}

/**
 * Every date a Countdown counts to (#1594), dates set to none dropped,
 * ordered nearest first with the dates already passed last.
 */
export function computeCountdowns(
  settings: CountdownSettings,
  now: Date,
  timeZone: string,
  events?: Pick<CalendarEvent, 'id' | 'startTime' | 'allDay' | 'title'>[],
): CountdownResult[] {
  const dates: CountdownDate[] = [settings, ...(settings.more ?? [])];
  return dates
    .map((d) => computeCountdown({ ...d, showTime: settings.showTime }, now, timeZone, events))
    .filter((r) => r.kind !== 'none')
    .map((r, n) => ({ r, n }))
    .sort((a, b) => nearness(a.r) - nearness(b.r) || a.n - b.n)
    .map(({ r }) => r);
}
