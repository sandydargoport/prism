'use client';

/**
 * The event sheet and its Edit and Add forms, for screens that show events
 * without the Calendar page around them (the dashboard and Today, #836).
 */
import { useState, type ReactNode } from 'react';
import type { CalendarEvent } from '@/types/calendar';
import { useAuth } from '@/components/providers';
import { AddEventModal } from '@/components/modals';
import { EventSheet } from './EventSheet';

/** An event as the Add Event form edits it. */
export function toEditableEvent(e: CalendarEvent) {
  return {
    id: e.id,
    title: e.title,
    description: e.description,
    location: e.location,
    startTime: e.startTime,
    endTime: e.endTime,
    allDay: e.allDay,
    color: e.color,
    recurring: e.recurring ?? false,
    recurrenceRule: e.recurrenceRule ?? undefined,
    reminderMinutes: e.reminderMinutes ?? undefined,
    calendarSourceId: e.calendarId !== 'local' ? e.calendarId : undefined,
  };
}

export function useEventSheet(onChanged: () => void, countdown?: {
  /** The dashboard this screen shows; its Countdown gets Count down to this (#1593). */
  dashboardId?: string | null;
  /** Called after Count down to this has changed that dashboard. */
  onSet?: () => void;
}): {
  open: (event: CalendarEvent) => void;
  add: (day: Date) => void;
  element: ReactNode;
} {
  const { activeUser } = useAuth();
  const [selected, setSelected] = useState<CalendarEvent | null>(null);
  const [editing, setEditing] = useState<CalendarEvent | null>(null);
  const [addingOn, setAddingOn] = useState<Date | null>(null);
  const [copying, setCopying] = useState<CalendarEvent | null>(null);
  const closeForm = () => { setEditing(null); setAddingOn(null); setCopying(null); };

  const element = (
    <>
      {selected && (
        <EventSheet
          event={selected}
          onClose={() => setSelected(null)}
          onEdit={() => { setEditing(selected); setSelected(null); }}
          onCopy={() => { setCopying(selected); setSelected(null); }}
          onDeleted={() => { setSelected(null); onChanged(); }}
          canHide={!activeUser || activeUser.role === 'parent'}
          onHiddenChange={() => { setSelected(null); onChanged(); }}
          dashboardId={countdown?.dashboardId}
          onCountdownSet={countdown?.onSet}
        />
      )}
      {(editing || addingOn || copying) && (
        <AddEventModal
          open
          onOpenChange={(open) => { if (!open) closeForm(); }}
          event={editing ? toEditableEvent(editing) : undefined}
          copyFrom={copying ? toEditableEvent(copying) : undefined}
          defaultDate={addingOn ?? undefined}
          onEventCreated={() => { closeForm(); onChanged(); }}
        />
      )}
    </>
  );
  return { open: setSelected, add: setAddingOn, element };
}
