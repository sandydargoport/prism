'use client';

import { eventDotBackground } from '@/lib/calendar/sharedEvents';
import { SlidingTitle } from '@/components/calendar/cells/SlidingTitle';
import { eventTintStyle } from '@/lib/design/eventStyle';
import { cn } from '@/lib/utils';
import type { CalendarEvent } from '@/types/calendar';
import { useTimeFormat } from '@/components/providers';
import { formatDisplayTime, isCalendarEventPast } from '@/lib/utils/timeFormat';

export type InlineCalendarEventProps = {
  event: CalendarEvent;
  onClick: (event: CalendarEvent) => void;
  compact?: boolean;
  showTime?: boolean;
  className?: string;
};

/**
 * Shared filled-chip / timed-dot treatment for compact calendar views.
 *
 * Spacing comes from custom properties rather than fixed classes, so a theme's
 * `events` mode can tighten the whole ramp. The fallbacks are the values that
 * were hard-coded here before, so a theme that says nothing renders exactly as
 * it always did.
 *
 * The `compact` prop is a different axis and stays: it is the caller saying
 * this chip is in a small cell. A theme says how tight the house likes its
 * calendar; the view says how much room this particular one has.
 */
export function InlineCalendarEvent({
  event,
  onClick,
  compact = false,
  showTime = true,
  className,
}: InlineCalendarEventProps) {
  const { timeFormat, displayTimezone } = useTimeFormat();
  const past = isCalendarEventPast(
    event.startTime,
    event.endTime,
    event.allDay,
    new Date(),
    displayTimezone
  );
  const time =
    showTime && !event.allDay
      ? formatDisplayTime(event.startTime, timeFormat, {}, displayTimezone)
      : null;

  return (
    <button
      type="button"
      title={event.title}
      onClick={(clickEvent) => {
        clickEvent.stopPropagation();
        onClick(event);
      }}
      className={cn(
        'w-full min-w-0 truncate rounded-md text-left transition-[background-color,filter,opacity]',
        'font-(--event-font-weight)',
        'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-seasonal-accent',
        'leading-tight',
        compact ? 'px-0.5 py-px text-4xs' : 'px-(--event-padding-x,0.25rem) py-(--event-padding-y,0.125rem) text-event',
        event.allDay ? 'block hover:brightness-95' : 'flex items-center gap-1 hover:bg-accent/60',
        past && 'opacity-55 saturate-[0.65]',
        className
      )}
      style={
        event.allDay
          ? eventTintStyle(event.color)
          : undefined
      }
    >
      {event.allDay ? (
        event.title
      ) : (
        <>
          <span
            aria-hidden
            data-keep-bg
            className={cn('shrink-0 rounded-full', compact ? 'h-1 w-1' : 'h-1.5 w-1.5')}
            style={{ background: eventDotBackground(event) }}
            data-event-mark
          />
          {time && <span className="shrink-0 tabular-nums text-muted-foreground">{time}</span>}
          <SlidingTitle className="text-foreground">{event.title}</SlidingTitle>
        </>
      )}
    </button>
  );
}
