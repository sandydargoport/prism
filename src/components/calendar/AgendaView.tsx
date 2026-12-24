'use client';

import { useNow } from '@/lib/hooks/useNow';
import { isInProgress } from '@/lib/calendar/nowNext';
import { eventTintStyle } from '@/lib/design/eventStyle';
import {
  format,
  isSameDay,
  addDays,
  startOfDay,
} from 'date-fns';
import { useTranslations } from 'next-intl';
import { useCallback } from 'react';
import { Calendar, UtensilsCrossed } from 'lucide-react';
import { useDraggable } from '@dnd-kit/core';
import { CSS } from '@dnd-kit/utilities';
import { cn } from '@/lib/utils';
import type { CalendarEvent } from '@/types/calendar';
import type { DayBucket } from '@/lib/hooks/useWeekViewData';
import { useDayDroppable, getMealTime, getChoreTime, getTaskTime, parseTimeOfDay, formatTimeOfDay, type OverlayItemRef } from './cells';
import { useTimeFormat } from '@/components/providers';
import {
  eventOccursOnDisplayDay,
  eventStartDisplayDate,
  eventStartsOnDisplayDay,
  formatDisplayTime,
  isCalendarEventPast,
  toDisplayDate,
  type TimeFormat,
} from '@/lib/utils/timeFormat';
import { withoutEndedEvents } from '@/lib/utils/pastEvents';
import { useStuckPins } from '@/lib/hooks/useStuckPins';
import { usePastEventsMode } from '@/lib/hooks/usePastEventsMode';
import { eventsOverlappingRange } from '@/lib/utils/calendarRange';
import { useDateLabels, type DateLabels } from '@/lib/hooks/useDateLabels';
import { useStartAtNext } from '@/lib/hooks/useStartAtNext';
import { startAnchor, type StartEntry } from '@/lib/utils/startAtNext';

const MEAL_FALLBACK_COLOR = '#10b981';
const CHORE_FALLBACK_COLOR = '#f59e0b';
const TASK_FALLBACK_COLOR = '#3b82f6';

export interface AgendaViewProps {
  events: CalendarEvent[];
  days?: number;
  maxEventsPerDay?: number;
  onEventClick?: (event: CalendarEvent) => void;
  emptyMessage?: string;
  displayMode?: 'inline' | 'cards';
  bucketsByDate?: Map<string, DayBucket>;
  enableDnd?: boolean;
  /** Override stripe color used for meals (Family calendar-group color). */
  mealColor?: string;
  /** Click handler for meal/chore/task overlay rows (opens edit modal). */
  onItemClick?: (ref: OverlayItemRef) => void;
  /** Open scrolled to the next event, the ones that are over above it
   *  (#1369). The dashboard widget sets it; the Calendar page does not. */
  startAtNext?: boolean;
  /** Grid lines (#1406): the rail beside each day's rows and a line between days. */
  bordered?: boolean;
}

/**
 * A unified agenda row — events, meals, chores, and tasks rendered with the
 * same height, padding, and stripe pattern. Meal/chore/task variants carry a
 * dragId so they can be dragged to other day sections; events stay read-only.
 */
type AgendaRow = {
  key: string;
  /** Sort key in minutes-since-midnight. Items without a time sort to the top. */
  sortMinutes: number;
  /** Whether this row has no time-of-day (renders "All day" / "—"). */
  floating: boolean;
  /** Optional drag id (`meal:<id>` etc.). Read-only for events. */
  dragId?: string;
  stripeColor: string;
  timeLabel: string;
  title: string;
  subtitle?: string;
  muted?: boolean;
  /** An event that has already ended (dimmed, not struck through: it was not
   *  "done", it is just over). */
  ended?: boolean;
  /** A timed event happening right now (#806): gets a "Now" tag. */
  inProgress?: boolean;
  /** An event that is over, whether or not it is dimmed (startAnchor). */
  over?: boolean;
  /** A timed event that starts this day: the only kind of row the list can
   *  open at. All-day and continuing events are the day's backdrop, and
   *  meals, chores and tasks are not events. */
  startCandidate?: boolean;
  /** Translated "Now", carried on the row so the item needs no hook. */
  nowLabel?: string;
  pendingApproval?: boolean;
  onClick?: () => void;
};

/**
 * Agenda order: by the display day an event starts on, all-day before timed
 * on the same day, then by start. An all-day start is UTC midnight of its
 * date; read through toDisplayDate it is the previous evening west of UTC,
 * which sorted it a day early.
 */
export function compareAgendaEvents(a: CalendarEvent, b: CalendarEvent, displayTimezone: string): number {
  const dc = startOfDay(eventStartDisplayDate(a.startTime, a.allDay, displayTimezone)).getTime()
    - startOfDay(eventStartDisplayDate(b.startTime, b.allDay, displayTimezone)).getTime();
  if (dc !== 0) return dc;
  if (a.allDay && !b.allDay) return -1;
  if (!a.allDay && b.allDay) return 1;
  return a.startTime.getTime() - b.startTime.getTime();
}

export function AgendaView({
  events,
  days = 14,
  maxEventsPerDay = 0,
  onEventClick,
  emptyMessage,
  displayMode = 'inline',
  bucketsByDate,
  enableDnd = false,
  mealColor,
  onItemClick,
  startAtNext = false,
  bordered = true,
}: AgendaViewProps) {
  const { displayTimezone, timeFormat } = useTimeFormat();
  const t = useTranslations('calendar');
  const cards = displayMode === 'cards';
  const { mode: pastEvents } = usePastEventsMode();
  // Ticks every 30 seconds, so an event leaves (or dims) when it ends rather
  // than at the next data refresh, the "Now" tag moves on as events start and
  // end, and the agenda rolls over at midnight.
  const now = useNow(30_000);
  const startDate = startOfDay(toDisplayDate(now, displayTimezone));

  // Scope the wide event list to the agenda horizon once, so the per-day
  // membership check below iterates a small slice instead of thousands.
  const inHorizon = eventsOverlappingRange(events, startDate, addDays(startDate, days));
  const scopedEvents = pastEvents === 'hide'
    ? withoutEndedEvents(inHorizon, now, displayTimezone)
    : inHorizon;
  const filteredEvents = scopedEvents
    .filter(e => Array.from({ length: days }, (_, i) => addDays(startDate, i))
      .some(date => eventOccursOnDisplayDay(
        e.startTime,
        e.endTime,
        e.allDay,
        date,
        displayTimezone,
      )))
    .sort((a, b) => compareAgendaEvents(a, b, displayTimezone));

  const eventsByDay: Array<{ date: Date; dayKey: string; rows: AgendaRow[] }> = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(startDate, i);
    const dayEvents = filteredEvents.filter(e => eventOccursOnDisplayDay(
      e.startTime,
      e.endTime,
      e.allDay,
      date,
      displayTimezone,
    ));
    const bucket = bucketsByDate?.get(format(date, 'yyyy-MM-dd'));
    const hasOverlay = bucket && (bucket.meals.length + bucket.chores.length + bucket.tasks.length > 0);
    if (dayEvents.length > 0 || hasOverlay) {
      const rows = buildAgendaRows({ date, events: dayEvents, bucket, onEventClick, mealColor, onItemClick, timeFormat, displayTimezone, t, now, dimEnded: pastEvents === 'dim' });
      eventsByDay.push({ date, dayKey: format(date, 'yyyy-MM-dd'), rows });
    }
  }

  // Where the list opens (#1369): the next event in progress or yet to start.
  const entries: StartEntry[] = eventsByDay.flatMap(({ dayKey, rows }) => rows.map((row) => ({
    key: `${dayKey}:${row.key}`,
    group: `day-${dayKey}`,
    over: Boolean(row.over),
    candidate: Boolean(row.startCandidate),
  })));
  const listRef = useStartAtNext(startAtNext ? withOneEnded(startAnchor(entries), entries) : null);
  const pinRef = useStuckPins();
  const setList = useCallback((el: HTMLElement | null) => {
    pinRef(el);
    if (startAtNext) listRef(el);
  }, [pinRef, listRef, startAtNext]);

  if (eventsByDay.length === 0) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-muted-foreground gap-2">
        <Calendar className="h-8 w-8" />
        <span className="text-sm">{emptyMessage ?? t('noUpcomingEvents')}</span>
      </div>
    );
  }

  return (
    <div ref={setList} data-agenda-list className="overflow-auto h-full -mr-2 pr-2">
      <div className="flex flex-col gap-(--agenda-group-gap)">
        {eventsByDay.map(({ date, dayKey, rows }, i) => (
          <AgendaDaySection
            key={date.toISOString()}
            bordered={bordered}
            divided={bordered && i > 0}
            date={date}
            dayKey={dayKey}
            rows={rows}
            maxEvents={maxEventsPerDay}
            cards={cards}
            enableDnd={enableDnd}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * The agenda opens one ended event above the next (#1509): with the day
 * heading pinned, the list shows the date, a greyed reminder of what is
 * over, and what is next.
 */
function withOneEnded(anchor: string | null, entries: StartEntry[]): string | null {
  const i = entries.findIndex((e) => e.key === anchor);
  if (i <= 0) return anchor;
  const prev = entries[i - 1]!;
  return prev.group === entries[i]!.group && prev.over && prev.candidate ? prev.key : anchor;
}

function AgendaDaySection({
  date,
  dayKey,
  rows,
  maxEvents,
  cards = false,
  enableDnd = false,
  bordered,
  divided,
}: {
  date: Date;
  dayKey: string;
  rows: AgendaRow[];
  maxEvents: number;
  cards?: boolean;
  enableDnd?: boolean;
  bordered: boolean;
  /** A line above this day, separating it from the one before. */
  divided: boolean;
}) {
  const { displayTimezone } = useTimeFormat();
  const t = useTranslations('calendar');
  const d = useDateLabels();
  const droppable = useDayDroppable({ date, enabled: cards && enableDnd });
  const displayRows = maxEvents > 0 ? rows.slice(0, maxEvents) : rows;
  const remainingCount = maxEvents > 0 ? rows.length - maxEvents : 0;
  // All-day and continuing events lead the day; they pin with the heading.
  const lead = displayRows.findIndex((r) => !(r.floating && !r.dragId));
  const pinnedRows = lead === -1 ? displayRows : displayRows.slice(0, lead);
  const scrollRows = lead === -1 ? [] : displayRows.slice(lead);

  return (
    <div
      ref={cards && enableDnd ? droppable.setNodeRef : undefined}
      data-scroll-anchor={`day-${dayKey}`}
      data-agenda-day=""
      data-scroll-pin-scope=""
      data-droppable-day={cards && enableDnd ? droppable.droppableId : undefined}
      className={cn(
        'rounded',
        divided && 'border-t border-border pt-3',
        cards && enableDnd && droppable.isOver && 'ring-2 ring-seasonal-accent shadow-xs bg-card/40 p-1',
      )}
    >
      {/* The day as a word in the display face, the date as quiet meta
          (#879): "Tomorrow  Nov 6", "Saturday  Nov 8". The normal text
          colour: a seasonal accent is too light to read on some cards. */}
      {/* The heading and the day's all-day events stay pinned while the day
          scrolls (#1509): an agenda opened at mid-day still says which day
          it is and what spans it. */}
      {/* No ground of its own until rows pass under it (#1550); then the
          widget's own fill (globals.css "Pinned agenda day"). */}
      <div data-scroll-pin="" data-agenda-day-pin="" data-keep-bg="" className={cn('sticky top-0 z-10 pb-(--agenda-row-gap)', cards ? 'data-stuck:bg-background' : 'data-stuck:bg-card')}>
      <div className="flex items-baseline gap-2 mb-2">
        <span className="text-title text-foreground" style={{ fontFamily: 'var(--font-display)' }} data-agenda-day-word>
          {agendaDayWord(date, displayTimezone, t, d)}
        </span>
        <span className="text-caption text-muted-foreground" data-agenda-day-date>{d.monthDay(date)}</span>
      </div>

      {pinnedRows.length > 0 && (
        <div className={cn('flex flex-col gap-(--agenda-row-gap) pl-2', bordered && 'border-l-2 border-border')}>
          {pinnedRows.map((row) => (
            <AgendaRowItem key={row.key} row={row} anchor={`${dayKey}:${row.key}`} cards={cards} bordered={bordered} />
          ))}
        </div>
      )}
      </div>

      <div data-agenda-rail="" className={cn('flex flex-col gap-(--agenda-row-gap) pl-2', bordered && 'border-l-2 border-border')}>
        {scrollRows.map((row) => (
          <AgendaRowItem key={row.key} row={row} anchor={`${dayKey}:${row.key}`} cards={cards} bordered={bordered} />
        ))}
        {remainingCount > 0 && (
          <div className="text-xs text-muted-foreground pl-2">
            {t('moreItems', { count: remainingCount })}
          </div>
        )}
      </div>
    </div>
  );
}

function buildAgendaRows({
  date,
  events,
  bucket,
  onEventClick,
  mealColor,
  onItemClick,
  timeFormat,
  displayTimezone,
  t,
  now,
  dimEnded,
}: {
  date: Date;
  events: CalendarEvent[];
  bucket?: DayBucket;
  onEventClick?: (event: CalendarEvent) => void;
  mealColor?: string;
  onItemClick?: (ref: OverlayItemRef) => void;
  timeFormat: TimeFormat;
  displayTimezone: string;
  t: (key: string, values?: Record<string, string | number | Date>) => string;
  now: Date;
  dimEnded: boolean;
}): AgendaRow[] {
  const rows: AgendaRow[] = [];

  for (const event of events) {
    const allDay = event.allDay;
    const startsToday = eventStartsOnDisplayDay(
      event.startTime,
      event.allDay,
      date,
      displayTimezone,
    );
    const floating = allDay || !startsToday;
    const over = isCalendarEventPast(event.startTime, event.endTime, event.allDay, now, displayTimezone);
    rows.push({
      key: `event-${event.id}`,
      sortMinutes: floating
        ? -1
        : toDisplayDate(event.startTime, displayTimezone).getHours() * 60
          + toDisplayDate(event.startTime, displayTimezone).getMinutes(),
      floating,
      stripeColor: event.color,
      timeLabel: allDay
        ? t('allDay')
        : startsToday
          ? formatDisplayTime(event.startTime, timeFormat, {}, displayTimezone)
          : t('continues'),
      title: event.title,
      subtitle: event.location,
      ended: dimEnded && over,
      over,
      startCandidate: !floating,
      inProgress: isInProgress(event, now),
      nowLabel: t('now'),
      onClick: onEventClick ? () => onEventClick(event) : undefined,
    });
  }

  if (bucket) {
    for (const meal of bucket.meals) {
      const mealTime = getMealTime(meal);
      const min = parseTimeOfDay(mealTime);
      rows.push({
        key: `meal-${meal.id}`,
        sortMinutes: min ?? -1,
        floating: min === null,
        dragId: `meal:${meal.id}`,
        stripeColor: mealColor ?? meal.cookedBy?.color ?? meal.createdBy?.color ?? MEAL_FALLBACK_COLOR,
        timeLabel: min !== null ? formatTimeLabel(mealTime, timeFormat) : meal.mealType,
        title: meal.name,
        subtitle: meal.cookedBy?.name ? t('cookedBy', { name: meal.cookedBy.name }) : undefined,
        muted: Boolean(meal.cookedAt),
        onClick: onItemClick ? () => onItemClick({ kind: 'meal', id: meal.id }) : undefined,
      });
    }
    for (const chore of bucket.chores) {
      const choreTime = getChoreTime(chore);
      const min = parseTimeOfDay(choreTime);
      rows.push({
        key: `chore-${chore.id}`,
        sortMinutes: min ?? -1,
        floating: min === null,
        dragId: `chore:${chore.id}`,
        stripeColor: chore.assignedTo?.color || CHORE_FALLBACK_COLOR,
        timeLabel: min !== null ? formatTimeLabel(choreTime!, timeFormat) : t('chore'),
        title: chore.title,
        subtitle: chore.assignedTo?.name,
        pendingApproval: Boolean(chore.pendingApproval),
        onClick: onItemClick ? () => onItemClick({ kind: 'chore', id: chore.id }) : undefined,
      });
    }
    for (const task of bucket.tasks) {
      const taskTime = getTaskTime(task);
      const min = parseTimeOfDay(taskTime);
      rows.push({
        key: `task-${task.id}`,
        sortMinutes: min ?? -1,
        floating: min === null,
        dragId: `task:${task.id}`,
        stripeColor: task.assignedTo?.color || TASK_FALLBACK_COLOR,
        timeLabel: min !== null ? formatTimeLabel(taskTime!, timeFormat) : t('task'),
        title: task.title,
        subtitle: task.assignedTo?.name,
        muted: task.completed,
        onClick: onItemClick ? () => onItemClick({ kind: 'task', id: task.id }) : undefined,
      });
    }
  }

  // Floating items (all-day events, untimed chores/tasks) come first; timed
  // items follow in chronological order.
  rows.sort((a, b) => {
    if (a.floating && !b.floating) return -1;
    if (!a.floating && b.floating) return 1;
    return a.sortMinutes - b.sortMinutes;
  });
  return rows;
}

function formatTimeLabel(hhmm: string, timeFormat: TimeFormat): string {
  return formatTimeOfDay(hhmm, timeFormat);
}

function AgendaRowItem({ row, anchor, cards = false, bordered = true }: {
  row: AgendaRow;
  anchor: string;
  cards?: boolean;
  /** Grid lines: off, a card keeps its fill and colour bar and loses its outline. */
  bordered?: boolean;
}) {
  const draggable = useDraggable({
    id: row.dragId ?? `__static__:${row.key}`,
    disabled: !row.dragId,
    data: { dragId: row.dragId },
  });

  const transformStyle: React.CSSProperties = {
    transform: CSS.Translate.toString(draggable.transform),
    // Panning stays the browser's; a drag waits for a long press (#1493).
    touchAction: row.dragId ? 'manipulation' : undefined,
    zIndex: draggable.isDragging ? 50 : undefined,
    ...(cards ? { borderLeft: `3px solid ${row.stripeColor}` } : eventTintStyle(row.stripeColor, 'border')),
  };

  const Tag: 'button' | 'div' = row.onClick ? 'button' : 'div';

  return (
    <Tag
      ref={row.dragId ? draggable.setNodeRef : undefined}
      onClick={row.onClick}
      data-scroll-anchor={anchor}
      data-ended={row.ended || undefined}
      type={Tag === 'button' ? 'button' : undefined}
      style={transformStyle}
      {...(row.dragId ? draggable.listeners : {})}
      {...(row.dragId ? draggable.attributes : {})}
      className={cn(
        'relative w-full text-left flex items-start gap-2 rounded p-(--agenda-row-padding)',
        cards
          ? cn('bg-card/85 backdrop-blur-xs shadow-xs hover:bg-card text-foreground', bordered && 'border border-border/40')
          : 'hover:brightness-95',
        'transition-colors touch-action-manipulation',
        row.dragId && 'cursor-grab active:cursor-grabbing',
        draggable.isDragging && 'opacity-60 ring-2 ring-seasonal-accent shadow-xl',
        (row.muted || row.ended) && 'opacity-60',
      )}
    >
      {row.pendingApproval && (
        <span
          aria-hidden
          className="absolute inset-0 pointer-events-none rounded"
          style={{ background: 'repeating-linear-gradient(45deg, rgba(168,85,247,0.18) 0 6px, rgba(168,85,247,0) 6px 12px)' }}
        />
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className={cn('text-xs', cards ? 'text-muted-foreground' : 'opacity-80')}>
            {row.timeLabel}
          </span>
          {row.inProgress && (
            // Solid fill with its own foreground: readable over glass (#891).
            <span data-agenda-now className="rounded-full bg-primary px-1.5 py-px text-xs font-semibold leading-tight text-primary-foreground">
              {row.nowLabel}
            </span>
          )}
        </div>
        <div className={cn('flex items-center gap-1 text-sm font-medium', 'text-foreground', row.muted && 'line-through')}>
          {row.dragId?.startsWith('meal:') && (
            <UtensilsCrossed aria-hidden className="h-3 w-3 shrink-0" style={cards ? { color: row.stripeColor } : undefined} />
          )}
          <span className="truncate">{row.title}</span>
        </div>
        {row.subtitle && (
          <div className={cn('text-xs truncate', cards ? 'text-muted-foreground' : 'opacity-80')}>
            {row.subtitle}
          </div>
        )}
      </div>
    </Tag>
  );
}

/** Today, Tomorrow, else the weekday; the date sits beside it as meta. */
export function agendaDayWord(
  date: Date,
  displayTimezone: string,
  t: (key: string, values?: Record<string, string | number | Date>) => string,
  d: DateLabels,
): string {
  const displayNow = toDisplayDate(new Date(), displayTimezone);
  if (isSameDay(date, displayNow)) return t('today');
  if (isSameDay(date, addDays(displayNow, 1))) return t('tomorrow');
  return d.weekdayLong(date);
}
