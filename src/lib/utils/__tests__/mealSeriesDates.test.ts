/**
 * Repeating meals (#1572): which dates a series covers in the next stretch.
 */
import { seriesDates } from '../mealSeriesDates';

describe('seriesDates', () => {
  // 2026-12-18 is a Friday.
  it('weekly: the first meal and each later week up to the end of the range', () => {
    expect(seriesDates('FREQ=WEEKLY', '2026-12-18', '2026-12-17', '2027-01-08')).toEqual({
      dates: ['2026-12-18', '2026-12-25', '2027-01-01', '2027-01-08'], ended: false,
    });
  });

  it('a later stretch starts after the dates already made', () => {
    expect(seriesDates('FREQ=WEEKLY', '2026-12-18', '2027-01-08', '2027-01-22').dates).toEqual(['2027-01-15', '2027-01-22']);
  });

  it('every weekday skips the weekend', () => {
    expect(seriesDates('FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', '2026-12-18', '2026-12-17', '2026-12-22').dates)
      .toEqual(['2026-12-18', '2026-12-21', '2026-12-22']);
  });

  it('custom every 3 days', () => {
    expect(seriesDates('FREQ=DAILY;INTERVAL=3', '2026-12-18', '2026-12-17', '2026-12-27').dates)
      .toEqual(['2026-12-18', '2026-12-21', '2026-12-24', '2026-12-27']);
  });

  it('COUNT ends the series', () => {
    expect(seriesDates('FREQ=WEEKLY;COUNT=2', '2026-12-18', '2026-12-17', '2027-03-01')).toEqual({
      dates: ['2026-12-18', '2026-12-25'], ended: true,
    });
  });

  it('UNTIL ends the series', () => {
    expect(seriesDates('FREQ=DAILY;UNTIL=20261220', '2026-12-18', '2026-12-17', '2027-03-01')).toEqual({
      dates: ['2026-12-18', '2026-12-19', '2026-12-20'], ended: true,
    });
  });

  it('an unreadable rule makes nothing and ends', () => {
    expect(seriesDates('nonsense', '2026-12-18', '2026-12-17', '2027-03-01')).toEqual({ dates: [], ended: true });
  });
});
