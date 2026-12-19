/**
 *
 * A modal dialog for creating and editing calendar events.
 * Simplified design inspired by Google Calendar's quick-add modal.
 *
 * USAGE:
 *   <AddEventModal
 *     open={isOpen}
 *     onOpenChange={setIsOpen}
 *     onEventCreated={(event) => console.log('Created:', event)}
 *   />
 *
 */

'use client';

import * as React from 'react';
import { useState, useMemo } from 'react';
import { Loader2, MapPin, AlignLeft, ChevronDown, ChevronUp } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { useTranslations } from 'next-intl';
import { useCalendarSources } from '@/lib/hooks';
import { useDateLabels } from '@/lib/hooks/useDateLabels';
import { useAuth, useTimeFormat } from '@/components/providers';
import { fromDisplayDateTime, toDisplayDate } from '@/lib/utils/timeFormat';
import { toast } from '@/components/ui/use-toast';
import { TimeDropdown } from './TimeDropdown';
import { readResponseError } from '@/lib/utils/responseError';
import { canAddEventsTo } from '@/lib/utils/calendarWritable';
import { RepeatPicker, repeatFromRule, type Repeat } from './RepeatPicker';
import { buildRepeatRule, firstRepeatDate, parseRepeatRule } from '@/lib/utils/repeatRule';
import { addDaysToKey, calendarDaysBetween } from '@/lib/utils/zonedDate';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  Button,
  Input,
  Label,
  Textarea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@/components/ui';
import { useResetOn } from '@/lib/hooks/useResetOn';

/**
 * Event data returned after creation
 */
export interface CreatedEvent {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  startTime: string;
  endTime: string;
  allDay: boolean;
  recurring: boolean;
  recurrenceRule: string | null;
  color: string | null;
  reminderMinutes: number | null;
}

/**
 * Event data for editing
 */
export interface EventToEdit {
  id: string;
  title: string;
  description?: string;
  location?: string;
  startTime: Date | string;
  endTime: Date | string;
  allDay?: boolean;
  recurring?: boolean;
  recurrenceRule?: string;
  color?: string;
  reminderMinutes?: number;
  calendarSourceId?: string;
}

/**
 * AddEventModal Props
 */
export interface AddEventModalProps {
  /** Whether the modal is open */
  open: boolean;
  /** Callback when open state changes */
  onOpenChange: (open: boolean) => void;
  /** Callback when event is successfully created or updated */
  onEventCreated?: (event: CreatedEvent) => void;
  /** Event to edit (if provided, modal is in edit mode) */
  event?: EventToEdit;
  /** Pre-fill start date when creating */
  defaultDate?: Date;
  /**
   * Event to copy (#1491): the form opens as a new event prefilled from it.
   * Saving creates a separate event; the source's id and series are not kept.
   */
  copyFrom?: EventToEdit;
}

/**
 * Reminder options, in minutes before the event. The label is built from an
 * ICU plural rather than a fixed string, so a language whose plural rules
 * differ from English ("1 Minute" vs "5 Minuten") still reads correctly.
 */
const REMINDER_OPTIONS = [
  { value: 5, unitKey: 'minutesBefore', count: 5 },
  { value: 10, unitKey: 'minutesBefore', count: 10 },
  { value: 15, unitKey: 'minutesBefore', count: 15 },
  { value: 30, unitKey: 'minutesBefore', count: 30 },
  { value: 60, unitKey: 'hoursBefore', count: 1 },
  { value: 1440, unitKey: 'daysBefore', count: 1 },
];

/** Format date for datetime-local input (YYYY-MM-DDTHH:mm) */
function formatDateTimeLocal(date: Date | string | undefined, timeZone?: string): string {
  const d = date ? (typeof date === 'string' ? new Date(date) : date) : new Date();
  if (isNaN(d.getTime())) return formatDateTimeLocal(undefined, timeZone);
  const displayDate = toDisplayDate(d, timeZone);
  const year = displayDate.getFullYear();
  const month = String(displayDate.getMonth() + 1).padStart(2, '0');
  const day = String(displayDate.getDate()).padStart(2, '0');
  const hours = String(displayDate.getHours()).padStart(2, '0');
  const minutes = String(displayDate.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/** Format date for date input (YYYY-MM-DD) */
function formatDateLocal(date: Date | string | undefined, timeZone?: string): string {
  const d = date ? (typeof date === 'string' ? new Date(date) : date) : new Date();
  if (isNaN(d.getTime())) return formatDateLocal(undefined, timeZone);
  const displayDate = toDisplayDate(d, timeZone);
  const year = displayDate.getFullYear();
  const month = String(displayDate.getMonth() + 1).padStart(2, '0');
  const day = String(displayDate.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Date-only events are floating calendar dates, not timezone-based instants. */
function formatAllDayDate(date: Date | string | undefined): string {
  const value = date ? (typeof date === 'string' ? new Date(date) : date) : new Date();
  return value.toISOString().slice(0, 10);
}

/** Convert Google's exclusive all-day end date to the inclusive form date. */
function formatAllDayEndDate(start: Date | string, end: Date | string): string {
  const startValue = typeof start === 'string' ? new Date(start) : start;
  const endValue = typeof end === 'string' ? new Date(end) : new Date(end.getTime());
  const isExclusiveMidnight = endValue.getTime() > startValue.getTime()
    && endValue.getUTCHours() === 0
    && endValue.getUTCMinutes() === 0
    && endValue.getUTCSeconds() === 0
    && endValue.getUTCMilliseconds() === 0;

  if (isExclusiveMidnight) endValue.setUTCDate(endValue.getUTCDate() - 1);
  return formatAllDayDate(endValue);
}

/**
 * ADD EVENT MODAL COMPONENT
 */
export function AddEventModal({
  open,
  onOpenChange,
  onEventCreated,
  event,
  defaultDate,
  copyFrom,
}: AddEventModalProps) {
  const isEditMode = !!event;
  const source = event ?? copyFrom;
  const t = useTranslations('calendar');
  const tActions = useTranslations('common.actions');
  const d = useDateLabels();

  // Fetch available calendars
  const { calendars } = useCalendarSources();
  const { activeUser } = useAuth();
  const { displayTimezone } = useTimeFormat();

  // Filter to calendars Prism can add events to, with showInEventModal enabled
  const writableCalendars = useMemo(() => {
    return calendars.filter(
      (cal) => cal.enabled && canAddEventsTo(cal) && cal.showInEventModal !== false
    );
  }, [calendars]);

  // Default target for a new event: the logged-in member's own calendar, so an
  // event they add is assigned to them without a manual pick. Fall back to the
  // shared Family calendar, then any writable calendar, then the anonymous
  // "Local only" bucket if nothing else exists.
  const defaultCalendarId = useMemo(() => {
    if (activeUser?.id) {
      const mine = writableCalendars.find((c) => c.user?.id === activeUser.id);
      if (mine) return mine.id;
    }
    const family = writableCalendars.find((c) => c.isFamily);
    if (family) return family.id;
    return writableCalendars.length > 0 ? writableCalendars[0]!.id : '';
  }, [writableCalendars, activeUser]);

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [startDate, setStartDate] = useState('');    // YYYY-MM-DD
  const [startTimeStr, setStartTimeStr] = useState(''); // HH:MM
  const [endDate, setEndDate] = useState('');
  const [endTimeStr, setEndTimeStr] = useState('');
  const [allDay, setAllDay] = useState(false);
  const [repeat, setRepeat] = useState<Repeat>({ kind: 'none' });
  const [reminderMinutes, setReminderMinutes] = useState<number | ''>('');
  // The calendar someone picked, or '' to follow the default. Derived rather
  // than copied: the calendars load after the modal can already be open, and
  // a new event has to land on the default once it is known.
  const [pickedCalendarId, setPickedCalendarId] = useState<string>('');
  const calendarSourceId = pickedCalendarId || defaultCalendarId;
  const [showMore, setShowMore] = useState(false);

  // Loading/error state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Resolve color from selected calendar's group
  const selectedCalendar = useMemo(() => {
    return writableCalendars.find((c) => c.id === calendarSourceId) ?? null;
  }, [calendarSourceId, writableCalendars]);

  const eventColor = useMemo(() => {
    if (!selectedCalendar) return undefined;
    // Priority: group color > calendar source color > user color
    return selectedCalendar.groupColor || selectedCalendar.color || selectedCalendar.user?.color || undefined;
  }, [selectedCalendar]);

  function addHour(hhmm: string, hrs = 1): string {
    const [h, m] = hhmm.split(':').map(Number);
    const total = (h! * 60 + m! + hrs * 60) % (24 * 60);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function handleStartTimeChange(time: string) {
    setStartTimeStr(time);
    // If end is same day and no longer after start, bump it
    if (startDate === endDate) {
      if (!endTimeStr || endTimeStr <= time) {
        setEndTimeStr(addHour(time));
      }
    }
  }

  function handleStartDateChange(date: string) {
    setStartDate(date);
    if (!endDate || endDate < date) setEndDate(date);
  }

  function handleAllDayChange(checked: boolean) {
    setAllDay(checked);
    if (!checked && !startTimeStr) {
      setStartTimeStr('09:00');
      setEndTimeStr('10:00');
    }
  }

  // Fill the form when the modal opens: from the event when editing, from the
  // clicked day or today otherwise. Keyed by the event's id rather than the
  // object, so a refreshed copy of the same event does not overwrite what is
  // being typed. The timezone is in the key because the times are shown in it.
  const fillKey = open
    ? `${event?.id ?? (copyFrom ? `copy:${copyFrom.id}` : 'new')}|${defaultDate?.getTime() ?? ''}|${displayTimezone}`
    : null;
  useResetOn(fillKey, () => {
    if (!open) return;
    setError(null);
    if (source) {
      setTitle(source.title);
      setDescription(source.description || '');
      setLocation(source.location || '');
      const isAllDay = source.allDay || false;
      setAllDay(isAllDay);
      const sd = isAllDay
        ? formatAllDayDate(source.startTime)
        : formatDateLocal(source.startTime, displayTimezone);
      const ed = isAllDay
        ? formatAllDayEndDate(source.startTime, source.endTime)
        : formatDateLocal(source.endTime, displayTimezone);
      setStartDate(sd);
      setEndDate(ed);
      if (!isAllDay) {
        const s = formatDateTimeLocal(source.startTime, displayTimezone);
        const e = formatDateTimeLocal(source.endTime, displayTimezone);
        setStartTimeStr(s.split('T')[1] ?? '09:00');
        setEndTimeStr(e.split('T')[1] ?? '10:00');
      } else {
        setStartTimeStr('');
        setEndTimeStr('');
      }
      setRepeat(repeatFromRule(source.recurrenceRule, sd, displayTimezone));
      setReminderMinutes(source.reminderMinutes ?? '');
      // A copy lands on the source's calendar only when that calendar takes
      // new events; a subscription or hidden calendar falls back to the default.
      const keepCalendar = !copyFrom
        || writableCalendars.some((c) => c.id === source.calendarSourceId);
      setPickedCalendarId(keepCalendar ? source.calendarSourceId || '' : '');
      setShowMore(!!(source.description || source.location || source.reminderMinutes || source.recurrenceRule));
      return;
    }
    setTitle(''); setDescription(''); setLocation('');
    setAllDay(false); setRepeat({ kind: 'none' }); setReminderMinutes('');
    setPickedCalendarId(''); setShowMore(false);
    // Calendar cells are already presentation-only wall dates.
    const d = defaultDate ? format(defaultDate, 'yyyy-MM-dd') : formatDateLocal(new Date(), displayTimezone);
    setStartDate(d);
    setEndDate(d);
    setStartTimeStr('09:00');
    setEndTimeStr('10:00');
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (!title.trim() || !startDate || !endDate) return;
    if (!allDay && (!startTimeStr || !endTimeStr)) return;

    // A weekly repeat on days the start is not on begins on the first of
    // them (Tue/Thu from a Monday starts Tuesday), so the series has no
    // stray first date. The end moves with it.
    const repeatSpec = repeat.kind === 'custom' ? repeat.spec
      : repeat.kind === 'preset' ? parseRepeatRule(repeat.rule, startDate, displayTimezone)
      : null;
    const fromDate = repeatSpec ? firstRepeatDate(startDate, repeatSpec) : startDate;
    const toDate = addDaysToKey(endDate, calendarDaysBetween(startDate, fromDate));
    const recurrenceRule = repeat.kind === 'none' ? ''
      : repeat.kind === 'custom' ? buildRepeatRule(repeat.spec, fromDate, allDay, displayTimezone)
      : repeat.rule;

    // All-day values are floating dates. Keep them in UTC so their calendar
    // date is stable and Google can receive an exclusive end date reliably.
    const startISO = allDay
      ? `${fromDate}T00:00:00.000Z`
      : fromDisplayDateTime(fromDate, startTimeStr, displayTimezone).toISOString();
    const endISO = allDay
      ? `${toDate}T23:59:59.000Z`
      : fromDisplayDateTime(toDate, endTimeStr, displayTimezone).toISOString();

    if (new Date(endISO) < new Date(startISO)) {
      setError(t('eventForm.endBeforeStart'));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const recurring = !!recurrenceRule;

      // An emptied field has to travel as an explicit null when editing. PATCH
      // only touches keys that are present in the body, and JSON.stringify
      // drops undefined ones, so sending undefined said "leave this alone":
      // clearing a description, a location or a reminder never reached the
      // server. On create there is nothing to clear, so undefined is right.
      const cleared = isEditMode ? null : undefined;
      const payload: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim() || cleared,
        location: location.trim() || cleared,
        startTime: startISO,
        endTime: endISO,
        allDay,
        recurring,
        recurrenceRule: recurring ? recurrenceRule : cleared,
        reminderMinutes: reminderMinutes !== '' ? Number(reminderMinutes) : cleared,
        calendarSourceId: calendarSourceId || cleared,
        color: eventColor || cleared,
      };

      const url = isEditMode ? `/api/events/${event.id}` : '/api/events';
      const method = isEditMode ? 'PATCH' : 'POST';

      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        // Reads the body only if the server said it is JSON, and names the
        // refused fields when it is. Previously this called .json() on whatever
        // came back, so an HTML error page (a 404 from an unrouted path, a
        // proxy 502, a stale client) surfaced as
        // `Unexpected token '<', "<!DOCTYPE "...` and the real status never
        // reached the person trying to save.
        const { message } = await readResponseError(response, t('eventForm.saveFailed'));
        throw new Error(message);
      }

      const savedEvent = await response.json();

      if (savedEvent.warning) {
        toast({
          title: t('eventForm.savedLocally'),
          description: savedEvent.warning,
          variant: 'warning',
        });
      }

      if (onEventCreated) {
        onEventCreated(savedEvent);
      }

      onOpenChange(false);
    } catch (err) {
      console.error('Failed to save event:', err);
      setError(err instanceof Error ? err.message : t('eventForm.saveFailed'));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t(isEditMode ? 'eventForm.titleEdit' : 'eventForm.titleNew')}</DialogTitle>
          <DialogDescription className="sr-only">
            {t(isEditMode ? 'eventForm.descriptionEdit' : 'eventForm.descriptionNew')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          {/* Title */}
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('eventForm.titlePlaceholder')}
            className="text-base border-0 border-b rounded-none px-0 focus-visible:ring-0 focus-visible:border-primary"
            autoFocus
            required
          />

          {/* Date & Time — Google Calendar style */}
          <div className="flex items-center gap-1 flex-wrap -mx-1 px-1 py-1 rounded-lg hover:bg-muted/40 transition-colors">
            {/* Start date */}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement | null)?.showPicker?.()}
                className="h-8 px-2.5 rounded-md text-sm font-medium hover:bg-muted transition-colors whitespace-nowrap"
              >
                {startDate ? d.weekdayMonthDay(parseISO(startDate + 'T00:00:00')) : t('eventForm.startDate')}
              </button>
              <input
                type="date"
                value={startDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                onClick={(e) => (e.currentTarget as HTMLInputElement).showPicker?.()}
                className="absolute inset-0 opacity-0 w-full cursor-pointer"
                required
              />
            </div>

            {/* Start time (hidden when all-day) */}
            {!allDay && (
              <TimeDropdown value={startTimeStr} onChange={handleStartTimeChange} />
            )}

            <span className="text-muted-foreground text-sm px-0.5">–</span>

            {/* End date (only shown when different from start) */}
            {endDate !== startDate && (
              <div className="relative">
                <button
                  type="button"
                  onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement | null)?.showPicker?.()}
                  className="h-8 px-2.5 rounded-md text-sm font-medium hover:bg-muted transition-colors whitespace-nowrap"
                >
                  {endDate ? d.weekdayMonthDay(parseISO(endDate + 'T00:00:00')) : t('eventForm.endDate')}
                </button>
                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  onClick={(e) => (e.currentTarget as HTMLInputElement).showPicker?.()}
                  className="absolute inset-0 opacity-0 w-full cursor-pointer"
                />
              </div>
            )}

            {/* End time (hidden when all-day) */}
            {!allDay && (
              <TimeDropdown
                value={endTimeStr}
                onChange={setEndTimeStr}
                minTime={startDate === endDate ? startTimeStr : undefined}
              />
            )}

            {/* All day toggle */}
            <div className="flex items-center gap-1.5 ml-1">
              <Switch id="event-all-day" checked={allDay} onCheckedChange={handleAllDayChange} />
              <Label htmlFor="event-all-day" className="text-sm cursor-pointer select-none">{t('allDay')}</Label>
            </div>

            {/* End date selector when all-day and same date (show explicit end date control) */}
            {allDay && endDate === startDate && (
              <div className="relative ml-0">
                <button
                  type="button"
                  onClick={(e) => (e.currentTarget.nextElementSibling as HTMLInputElement | null)?.showPicker?.()}
                  className="h-8 px-2.5 rounded-md text-sm font-medium hover:bg-muted transition-colors whitespace-nowrap text-muted-foreground"
                >
                  {endDate ? d.weekdayMonthDay(parseISO(endDate + 'T00:00:00')) : t('eventForm.endDate')}
                </button>
                <input
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  onClick={(e) => (e.currentTarget as HTMLInputElement).showPicker?.()}
                  className="absolute inset-0 opacity-0 w-full cursor-pointer"
                />
              </div>
            )}
          </div>

          {/* Calendar Selection */}
          <Select value={calendarSourceId} onValueChange={setPickedCalendarId}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder={t('eventForm.selectCalendar')} />
            </SelectTrigger>
            <SelectContent>
              {writableCalendars.map((cal) => (
                <SelectItem key={cal.id} value={cal.id}>
                  <div className="flex items-center gap-2">
                    <div
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: cal.groupColor || cal.color || '#3B82F6' }}
                    />
                    <span className="truncate">{cal.displayName || cal.dashboardCalendarName}</span>
                    {cal.groupName && cal.groupName !== (cal.displayName || cal.dashboardCalendarName) && (
                      <span
                        className="text-xs font-medium shrink-0 px-1.5 py-0.5 rounded-full"
                        style={{
                          backgroundColor: (cal.groupColor || '#3B82F6') + '20',
                          color: cal.groupColor || '#3B82F6',
                        }}
                      >
                        {cal.groupName}
                      </span>
                    )}
                    {cal.provider === 'google' && (
                      <span className="text-xs text-muted-foreground shrink-0">Google</span>
                    )}
                    {cal.provider === 'caldav' && (
                      <span className="text-xs text-muted-foreground shrink-0">CalDAV</span>
                    )}
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Sync-behavior hint. Local is the default and needs no label; the
              only thing worth clarifying is that connected accounts push
              outward — and only once such an account actually exists. */}
          {writableCalendars.some((c) => c.provider !== 'local') && (
            <p className="text-xs text-muted-foreground">
              {t('eventForm.syncHint')}
            </p>
          )}

          {/* More options toggle */}
          <button
            type="button"
            onClick={() => setShowMore(!showMore)}
            className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            {showMore ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            {t(showMore ? 'eventForm.lessOptions' : 'eventForm.moreOptions')}
          </button>

          {showMore && (
            <div className="space-y-3">
              {/* Location */}
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
                <Input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder={t('eventForm.locationPlaceholder')}
                  className="flex-1"
                />
              </div>

              {/* Description */}
              <div className="flex items-start gap-2">
                <AlignLeft className="h-4 w-4 text-muted-foreground shrink-0 mt-2.5" />
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('eventForm.descriptionPlaceholder')}
                  rows={2}
                  className="flex-1"
                />
              </div>

              {/* Recurrence */}
              <RepeatPicker value={repeat} onChange={setRepeat} startKey={startDate} timeZone={displayTimezone} />

              {/* Reminder */}
              <Select
                value={reminderMinutes !== '' ? String(reminderMinutes) : 'none'}
                onValueChange={(value) => setReminderMinutes(value === 'none' ? '' : Number(value))}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={t('eventForm.noReminder')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('eventForm.noReminder')}</SelectItem>
                  {REMINDER_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={String(option.value)}>
                      {t(`eventForm.reminder.${option.unitKey}`, { count: option.count })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Error message */}
          {error && (
            <div className="text-sm text-destructive bg-destructive/10 p-3 rounded-lg">
              {error}
            </div>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
            >
              {tActions('cancel')}
            </Button>
            <Button type="submit" disabled={!title.trim() || !startDate || !endDate || (!allDay && (!startTimeStr || !endTimeStr)) || isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  {t('eventForm.saving')}
                </>
              ) : (
                tActions('save')
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
