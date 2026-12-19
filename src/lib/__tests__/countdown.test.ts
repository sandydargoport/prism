import { computeCountdown, countdownSentence, readCountdownSettings } from '@/lib/countdown';

// A zone far from UTC, so counting in UTC or the device's zone would be off by a day.
const ZONE = 'America/Chicago';

describe('countdown (#1231)', () => {
  it('counts whole days until a date, turning over at household midnight', () => {
    // 23:30 on 1 Dec in Chicago is already 2 Dec in UTC.
    const lateEvening = new Date('2026-12-02T05:30:00Z');
    const r = computeCountdown({ label: 'Vacation', date: '2026-12-13' }, lateEvening, ZONE);
    expect(r).toEqual({ kind: 'days', direction: 'until', days: 12, label: 'Vacation' });
    expect(countdownSentence(r)).toBe('Vacation in 12 days');

    const justAfterMidnight = new Date('2026-12-02T06:01:00Z');
    expect(computeCountdown({ date: '2026-12-13' }, justAfterMidnight, ZONE)).toMatchObject({ days: 11 });
  });

  it('counts days since a past date', () => {
    const r = computeCountdown({ label: 'the last haircut', date: '2026-11-28' }, new Date('2026-12-01T18:00:00Z'), ZONE);
    expect(r).toMatchObject({ kind: 'days', direction: 'since', days: 3 });
    expect(countdownSentence(r)).toBe('3 days since the last haircut');
  });

  it('says today on the day itself', () => {
    expect(computeCountdown({ date: '2026-12-01' }, new Date('2026-12-01T20:00:00Z'), ZONE).kind).toBe('today');
  });

  it('shows hours and minutes under a day only when asked and a time is set', () => {
    const now = new Date('2026-12-01T20:00:00Z'); // 14:00 in Chicago
    const s = { label: 'Flight', date: '2026-12-02', time: '09:30' };
    expect(computeCountdown(s, now, ZONE)).toMatchObject({ kind: 'days', days: 1 });
    const r = computeCountdown({ ...s, showTime: true }, now, ZONE);
    expect(r).toEqual({ kind: 'time', direction: 'until', hours: 19, minutes: 30, label: 'Flight' });
    expect(countdownSentence(r)).toBe('Flight in 19 h 30 min');
  });

  it('follows a picked event that has moved, and falls back to its stored date', () => {
    const s = { eventId: 'e1', date: '2026-12-20' };
    const now = new Date('2026-12-01T18:00:00Z');
    const moved = [{ id: 'e1', title: 'School play', allDay: true, startTime: new Date('2026-12-25T00:00:00Z') }];
    expect(computeCountdown(s, now, ZONE, moved)).toMatchObject({ days: 24, label: 'School play' });
    expect(computeCountdown(s, now, ZONE, [])).toMatchObject({ days: 19 });
  });

  it('has nothing to show without a date, and drops malformed settings', () => {
    expect(computeCountdown({}, new Date(), ZONE).kind).toBe('none');
    expect(readCountdownSettings({ date: 'soon', time: '25:00', showTime: 'yes' })).toEqual({
      label: undefined, date: undefined, time: undefined, showTime: false, eventId: undefined,
    });
  });
});
