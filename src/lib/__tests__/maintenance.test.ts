/**
 * Maintenance reminders (#1444): the page and widget say how far off each one
 * is, and the widget lists only what is overdue or due soon.
 */
import { daysUntilDue, dueLabel, dueSoon, scheduleLabel, sortByNextDue } from '../maintenance';

const TODAY = '2026-03-10';

describe('dueLabel', () => {
  it('names overdue, today, tomorrow and later in days', () => {
    expect(dueLabel('2026-03-07', TODAY)).toBe('Overdue by 3 days');
    expect(dueLabel('2026-03-09', TODAY)).toBe('Overdue by 1 day');
    expect(dueLabel('2026-03-10', TODAY)).toBe('Due today');
    expect(dueLabel('2026-03-11', TODAY)).toBe('Due tomorrow');
    expect(dueLabel('2026-03-15', TODAY)).toBe('Due in 5 days');
  });

  it('counts calendar days across a month end', () => {
    expect(daysUntilDue('2026-04-01', '2026-03-31')).toBe(1);
  });
});

describe('dueSoon', () => {
  const items = [
    { id: 'later', nextDue: '2026-06-01' },
    { id: 'soon', nextDue: '2026-03-20' },
    { id: 'edge', nextDue: '2026-03-24' },
    { id: 'past', nextDue: '2026-02-01' },
    { id: 'beyond', nextDue: '2026-03-25' },
  ];

  it('keeps overdue and the next 14 days, soonest first', () => {
    expect(dueSoon(items, TODAY).map((r) => r.id)).toEqual(['past', 'soon', 'edge']);
  });

  it('takes a window', () => {
    expect(dueSoon(items, TODAY, 0).map((r) => r.id)).toEqual(['past']);
  });
});

describe('sortByNextDue', () => {
  it('sorts soonest first without changing the input', () => {
    const input = [{ nextDue: '2026-05-01' }, { nextDue: '2026-04-01' }];
    expect(sortByNextDue(input).map((r) => r.nextDue)).toEqual(['2026-04-01', '2026-05-01']);
    expect(input[0]!.nextDue).toBe('2026-05-01');
  });
});

describe('scheduleLabel', () => {
  it('spells out a custom interval', () => {
    expect(scheduleLabel({ schedule: 'custom', customIntervalDays: 45 })).toBe('Every 45 days');
    expect(scheduleLabel({ schedule: 'quarterly', customIntervalDays: null })).toBe('Every 3 months');
  });
});
