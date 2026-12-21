'use client';

/**
 * Countdown (#1231): one big "N days until" or "N days since" a date, read
 * from across a room. The date is typed in or taken from a calendar event in
 * More > Edit layout > Widgets. Days are counted in the household time zone,
 * turning over at local midnight; with "Show hours" on, the last day counts
 * down in hours and minutes. It can hold more than one date (#1594): the
 * nearest is the big number and the others are rows below it.
 */
import * as React from 'react';
import { WidgetContainer, WidgetEmpty } from './WidgetContainer';
import { Emoji } from '@/components/ui/Emoji';
import { useCountdown } from '@/lib/hooks/useCountdown';
import { countdownAmount, countdownSentence } from '@/lib/countdown';
import type { CalendarEvent } from '@/types/calendar';

export interface CountdownWidgetProps {
  /** The widget's layout settings (label, date, time, showTime, eventId). */
  settings?: Record<string, unknown>;
  /** Calendar events, so a picked event that moves is followed. */
  events?: CalendarEvent[];
  /** Tests pass a fixed clock and zone. */
  now?: Date;
  timeZone?: string;
  gridW?: number;
  gridH?: number;
}

export function CountdownWidget({ settings, events, now: fixedNow, timeZone, gridH }: CountdownWidgetProps) {
  const [result = { kind: 'none' as const }, ...rest] = useCountdown(settings, events, fixedNow, timeZone);
  const compact = (gridH ?? 10) < 7;
  const big = rest.length ? 'text-4xl' : 'text-5xl';

  return (
    <WidgetContainer title="Countdown" widgetType="countdown" icon={<Emoji e="⏳" />} showHeader={!compact}>
      {result.kind === 'none' ? (
        <WidgetEmpty icon={<Emoji e="⏳" />} message="Pick a date in Edit layout" />
      ) : (
        <div
          className="flex h-full flex-col items-center justify-center text-center"
          data-countdown={result.kind === 'today' ? 'today' : result.direction}
          aria-label={countdownSentence(result)}
        >
          {result.kind === 'today' ? (
            <span className="text-4xl font-semibold text-success" data-countdown-number>Today!</span>
          ) : (
            <>
              <span className={`${big} font-semibold tabular-nums leading-none`} data-countdown-number>
                {result.kind === 'days' ? result.days : countdownAmount(result)}
              </span>
              <span className="mt-1 text-sm uppercase tracking-wide text-muted-foreground" data-countdown-unit>
                {result.kind === 'days'
                  ? `${result.days === 1 ? 'day' : 'days'} ${result.direction}`
                  : result.direction === 'until' ? 'to go' : 'ago'}
              </span>
            </>
          )}
          {result.label && <span className="mt-2 max-w-full truncate text-xl font-medium" data-countdown-label>{result.label}</span>}
          {rest.length > 0 && (
            <ul className="m-0 mt-3 flex w-full min-h-0 list-none flex-col gap-1 overflow-hidden p-0 text-sm text-muted-foreground">
              {rest.map((r, n) => (
                <li key={n} className="truncate" data-countdown-row>{countdownSentence(r)}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </WidgetContainer>
  );
}
