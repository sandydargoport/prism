/**
 * "Count down to this" on an event's sheet (#1593): points a dashboard's
 * Countdown widget at the event, as picking it in the widget's own settings
 * does, and adds a Countdown widget when the dashboard has none.
 */
import type { CalendarEvent } from '@/types/calendar';
import type { WidgetConfig } from '@/lib/hooks/useLayouts';
import { eventTarget, hasCountdownDate, readCountdownSettings } from '@/lib/countdown';
import { findNextFreeSlot } from '@/lib/utils/widgetPlacement';

type CountedEvent = Pick<CalendarEvent, 'id' | 'title' | 'startTime' | 'allDay'>;

/**
 * The widgets with the first Countdown also counting to `event`. A Countdown
 * with no date takes the event as its date; one that already counts to
 * something keeps it and gets the event as one more date (#1594). An event it
 * already counts to is not added twice. Every other widget is kept as it was.
 */
export function pointCountdownAt(widgets: WidgetConfig[], event: CountedEvent, timeZone: string): WidgetConfig[] {
  const t = eventTarget(event, timeZone);
  const target = (settings?: Record<string, unknown>): Record<string, unknown> => {
    const next: Record<string, unknown> = { ...(settings ?? {}), eventId: event.id, date: t.date, time: t.time, label: event.title };
    if (next.time === undefined) delete next.time;
    return next;
  };
  const add = (settings?: Record<string, unknown>): Record<string, unknown> => {
    const s = readCountdownSettings(settings);
    if (!hasCountdownDate(s)) return target(settings);
    const dates = [s, ...(s.more ?? [])];
    if (dates.some((d) => d.eventId === event.id)) return settings ?? {};
    const more = [...((settings?.more as unknown[] | undefined) ?? []), target()];
    return { ...settings, more };
  };
  const at = widgets.findIndex((w) => w.i === 'countdown');
  if (at >= 0) {
    return widgets.map((w, n) => (n === at ? { ...w, visible: true, settings: add(w.settings) } : w));
  }
  // The registry's default size for a Countdown, kept here so the Calendar
  // page does not load every widget to count down to one event.
  const w = 10;
  const h = 8;
  const { x, y } = findNextFreeSlot(widgets, w, h);
  return [...widgets, { i: 'countdown', x, y, w, h, visible: true, settings: target() }];
}

type StoredLayout = { id: string; name: string; isDefault: boolean; widgets: WidgetConfig[] };

/**
 * Saves the change to the dashboard `dashboardId` (the one this screen shows),
 * or to the household's default dashboard when there is none in use here.
 * Returns false when the dashboard could not be found or saved.
 */
export async function countDownToEvent(event: CountedEvent, timeZone: string, dashboardId?: string | null): Promise<boolean> {
  const listed = await fetch('/api/layouts');
  if (!listed.ok) return false;
  const { layouts = [] } = (await listed.json()) as { layouts?: StoredLayout[] };
  const dashboard = (dashboardId && layouts.find((l) => l.id === dashboardId))
    || layouts.find((l) => l.isDefault) || layouts[0];
  if (!dashboard) return false;
  const saved = await fetch(`/api/layouts/${dashboard.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ widgets: pointCountdownAt(dashboard.widgets ?? [], event, timeZone) }),
  });
  return saved.ok;
}
