/**
 * Maintenance reminders on the page and the widget (#1444): how far off each
 * one is, in the household's days, and which are due soon.
 */
import { calendarDaysBetween } from '@/lib/utils/zonedDate';

export interface MaintenanceReminder {
  id: string;
  title: string;
  category: 'car' | 'home' | 'appliance' | 'yard' | 'other';
  description: string | null;
  schedule: 'monthly' | 'quarterly' | 'annually' | 'custom';
  customIntervalDays: number | null;
  lastCompleted: string | null;
  nextDue: string;
  notes: string | null;
  assignedTo?: { id: string; name: string | null; color: string | null } | null;
}

/** How many days the widget looks ahead. */
export const DUE_SOON_DAYS = 14;

/** Days from today to the due date: negative when overdue. */
export function daysUntilDue(nextDue: string, today: string): number {
  return calendarDaysBetween(today, nextDue);
}

/** "Overdue by 3 days", "Due today", "Due tomorrow", "Due in 5 days". */
export function dueLabel(nextDue: string, today: string): string {
  const days = daysUntilDue(nextDue, today);
  if (days < 0) return `Overdue by ${-days} ${days === -1 ? 'day' : 'days'}`;
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  return `Due in ${days} days`;
}

/** Soonest first; the API sorts too, but a saved edit changes the order. */
export function sortByNextDue<T extends { nextDue: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => a.nextDue.localeCompare(b.nextDue));
}

/** What the widget lists: overdue, or due within `days` of today. */
export function dueSoon<T extends { nextDue: string }>(items: T[], today: string, days = DUE_SOON_DAYS): T[] {
  return sortByNextDue(items.filter((r) => daysUntilDue(r.nextDue, today) <= days));
}

export const SCHEDULE_LABELS: Record<MaintenanceReminder['schedule'], string> = {
  monthly: 'Monthly',
  quarterly: 'Every 3 months',
  annually: 'Every year',
  custom: 'Custom',
};

/** "Every 45 days" for a custom schedule, the plain name otherwise. */
export function scheduleLabel(r: Pick<MaintenanceReminder, 'schedule' | 'customIntervalDays'>): string {
  if (r.schedule === 'custom') return `Every ${r.customIntervalDays || 30} days`;
  return SCHEDULE_LABELS[r.schedule];
}

export const CATEGORY_LABELS: Record<MaintenanceReminder['category'], string> = {
  car: 'Car',
  home: 'Home',
  appliance: 'Appliance',
  yard: 'Yard',
  other: 'Other',
};
