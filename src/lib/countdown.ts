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
}

export type CountdownResult =
  | { kind: 'none' }
  | { kind: 'today'; label: string }
  | { kind: 'days'; direction: 'until' | 'since'; days: number; label: string }
  | { kind: 'time'; direction: 'until' | 'since'; hours: number; minutes: number; label: string };

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Reads stored settings, dropping anything malformed. */
export function readCountdownSettings(raw: unknown): CountdownSettings {
  if (!raw || typeof raw !== 'object') return {};
  const r = raw as Record<string, unknown>;
  const date = typeof r.date === 'string' ? parseDateOnly(r.date) : null;
  return {
    label: typeof r.label === 'string' ? r.label : undefined,
    date: date ?? undefined,
    time: typeof r.time === 'string' && TIME_RE.test(r.time) ? r.time : undefined,
    showTime: r.showTime === true,
    eventId: typeof r.eventId === 'string' ? r.eventId : undefined,
  };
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
