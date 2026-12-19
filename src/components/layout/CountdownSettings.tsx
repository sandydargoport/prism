'use client';

/**
 * The Countdown widget's own settings (#1231), in More > Edit layout >
 * Widgets: what it counts to, typed in or taken from a calendar event, and
 * whether the last day counts in hours and minutes.
 */
import * as React from 'react';
import { useState } from 'react';
import { useTimeFormat } from '@/components/providers';
import { useCalendarEvents } from '@/lib/hooks/useCalendarEvents';
import { eventTarget, readCountdownSettings, type CountdownSettings } from '@/lib/countdown';
import { todayKey } from '@/lib/utils/zonedDate';
import { cn } from '@/lib/utils';

const field = 'min-h-[44px] w-full rounded-md border border-foreground/30 bg-background px-3 text-body pointer-fine:min-h-8';
const chip = (on: boolean) => cn(
  'flex min-h-[48px] items-center gap-1.5 rounded-full border-[1.5px] px-4 text-body transition-colors pointer-fine:min-h-8 pointer-fine:border pointer-fine:px-2.5 pointer-fine:text-caption pointer-fine:font-medium',
  on ? 'border-foreground bg-foreground text-background' : 'border-foreground/30 hover:bg-muted',
);
const note = 'm-0 text-caption text-muted-foreground';

/** Upcoming calendar events to count to, fetched only once the list is opened. */
function EventChoices({ onPick }: { onPick: (s: Pick<CountdownSettings, 'eventId' | 'date' | 'time'> & { title: string }) => void }) {
  const { householdTimezone } = useTimeFormat();
  const { events, loading } = useCalendarEvents({ daysToShow: 365, useDemoFallback: false });
  const today = todayKey(householdTimezone);
  const upcoming = events
    .map((e) => ({ e, t: eventTarget(e, householdTimezone) }))
    .filter(({ t }) => t.date >= today)
    .sort((a, b) => (a.t.date + (a.t.time ?? '')).localeCompare(b.t.date + (b.t.time ?? '')))
    .slice(0, 40);
  if (loading && upcoming.length === 0) return <p className={note}>Loading events...</p>;
  if (upcoming.length === 0) return <p className={note}>No upcoming events in the next year.</p>;
  return (
    <ul className="m-0 flex max-h-64 list-none flex-col gap-1 overflow-y-auto p-0" aria-label="Upcoming events">
      {upcoming.map(({ e, t }) => (
        <li key={e.id}>
          <button type="button" className="w-full rounded-md px-2 py-1.5 text-left text-body hover:bg-muted" data-countdown-event={e.id}
            onClick={() => onPick({ eventId: e.id, date: t.date, time: t.time, title: e.title })}>
            <span className="tabular-nums text-muted-foreground">{t.date}</span> {e.title}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function CountdownSettingsSection({ settings, onChange }: {
  settings: Record<string, unknown> | undefined;
  onChange: (next: Record<string, unknown>) => void;
}) {
  const s = readCountdownSettings(settings);
  const [picking, setPicking] = useState(false);
  const put = (patch: Partial<CountdownSettings>) => {
    const next: Record<string, unknown> = { ...(settings ?? {}), ...patch };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    onChange(next);
  };

  return (
    <section data-widget-style="countdown">
      <h3 className="m-0 mb-2 text-caption font-medium uppercase tracking-[0.1em] text-muted-foreground">Counts to</h3>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1 text-body">
          <span className="text-muted-foreground">Label</span>
          <input className={field} value={s.label ?? ''} placeholder="Vacation" aria-label="Countdown label"
            onChange={(e) => put({ label: e.target.value })} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-body">
            <span className="text-muted-foreground">Date</span>
            {/* A typed date drops the event link: the date is now the user's own. */}
            <input type="date" className={field} value={s.date ?? ''} aria-label="Countdown date"
              onChange={(e) => put({ date: e.target.value || undefined, eventId: undefined })} />
          </label>
          <label className="flex flex-col gap-1 text-body">
            <span className="text-muted-foreground">Time (optional)</span>
            <input type="time" className={field} value={s.time ?? ''} aria-label="Countdown time"
              onChange={(e) => put({ time: e.target.value || undefined, eventId: undefined })} />
          </label>
        </div>
        <button type="button" className={cn(chip(picking), 'self-start')} aria-expanded={picking} onClick={() => setPicking(!picking)} data-countdown-pick>
          From a calendar event
        </button>
        {picking && (
          <EventChoices onPick={({ title, ...picked }) => {
            put({ ...picked, label: s.label?.trim() ? s.label : title });
            setPicking(false);
          }} />
        )}
        {s.eventId && <p className={note} data-countdown-linked>Follows the calendar event if it moves.</p>}
        <div className="flex flex-col gap-1">
          <button type="button" role="switch" aria-checked={s.showTime === true} className={cn(chip(s.showTime === true), 'self-start')}
            onClick={() => put({ showTime: !s.showTime })} data-countdown-show-time>
            Show hours under a day
          </button>
          <p className={note}>
            {s.showTime ? 'In the last day it counts hours and minutes, when a time is set.' : 'Counts whole days, turning over at midnight.'}
          </p>
        </div>
      </div>
    </section>
  );
}
