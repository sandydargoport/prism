/**
 * Repeating tasks (#1495): when the next one is due, and what rule it carries.
 */
import { nextRepeat, readRepeatInput } from '../taskRepeat';

describe('nextRepeat', () => {
  it('weekly, ticked on its day: the same weekday next week', () => {
    // 2026-12-07 is a Monday.
    expect(nextRepeat('FREQ=WEEKLY', '2026-12-07', '2026-12-07')).toEqual({ dueDate: '2026-12-14', rule: 'FREQ=WEEKLY' });
  });

  it('ticked early: the date after the due date, not after today', () => {
    expect(nextRepeat('FREQ=WEEKLY', '2026-12-11', '2026-12-07')?.dueDate).toBe('2026-12-18');
  });

  it('ticked late: the first date after today, so the next one is not overdue at once', () => {
    expect(nextRepeat('FREQ=WEEKLY', '2026-11-23', '2026-12-07')?.dueDate).toBe('2026-12-14');
    expect(nextRepeat('FREQ=DAILY', '2026-12-01', '2026-12-07')?.dueDate).toBe('2026-12-08');
  });

  it('every 3 months on the 18th keeps its day of the month', () => {
    expect(nextRepeat('FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=18', '2026-12-18', '2026-12-18')?.dueDate).toBe('2027-03-18');
  });

  it('every 10 days', () => {
    expect(nextRepeat('FREQ=DAILY;INTERVAL=10', '2026-12-07', '2026-12-07')?.dueDate).toBe('2026-12-17');
  });

  it('with no due date, counts from today', () => {
    expect(nextRepeat('FREQ=WEEKLY', null, '2026-12-07')?.dueDate).toBe('2026-12-14');
  });

  it('carries a COUNT down, and stops when it is used up', () => {
    expect(nextRepeat('FREQ=WEEKLY;COUNT=3', '2026-12-07', '2026-12-07')).toEqual({ dueDate: '2026-12-14', rule: 'FREQ=WEEKLY;COUNT=2' });
    expect(nextRepeat('FREQ=WEEKLY;COUNT=1', '2026-12-07', '2026-12-07')).toBeNull();
  });

  it('stops after its UNTIL', () => {
    expect(nextRepeat('FREQ=WEEKLY;UNTIL=20261210', '2026-12-07', '2026-12-07')).toBeNull();
  });

  it('gives nothing for a rule it cannot read', () => {
    expect(nextRepeat('not a rule', '2026-12-07', '2026-12-07')).toBeNull();
  });
});

describe('readRepeatInput', () => {
  it('takes an RRULE, with or without its prefix, and null or empty for none', () => {
    expect(readRepeatInput('RRULE:FREQ=WEEKLY')).toBe('FREQ=WEEKLY');
    expect(readRepeatInput('FREQ=MONTHLY;INTERVAL=3')).toBe('FREQ=MONTHLY;INTERVAL=3');
    expect(readRepeatInput(null)).toBeNull();
    expect(readRepeatInput('')).toBeNull();
  });

  it('refuses what is not a rule', () => {
    expect(readRepeatInput('weekly')).toBeUndefined();
    expect(readRepeatInput(7)).toBeUndefined();
  });
});
