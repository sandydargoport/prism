/**
 * A series deleted while a reader is making its meals (seen in CI): the read
 * must not fail.
 */
const select = jest.fn();
const update = jest.fn();
const insert = jest.fn();

jest.mock('@/lib/db/client', () => ({
  db: {
    select: () => ({ from: () => ({ where: select }) }),
    update: () => ({ set: () => ({ where: () => ({ returning: update }) }) }),
    insert: () => ({ values: insert }),
  },
}));
jest.mock('@/lib/cache/cacheKeys', () => ({ invalidateEntity: jest.fn() }));

import { makeSeriesMealsThrough } from '../mealSeries';

const series = {
  id: 'series-1',
  rule: 'FREQ=WEEKLY',
  startDate: '2026-01-04',
  madeThrough: '2026-01-04',
  template: { name: 'Pizza night', mealType: 'dinner' },
  createdBy: null,
};

beforeEach(() => {
  select.mockResolvedValue([series]);
  update.mockResolvedValue([{ id: 'series-1' }]);
});

describe('makeSeriesMealsThrough', () => {
  it('skips a series deleted between the claim and the insert', async () => {
    insert.mockRejectedValue(Object.assign(new Error('Failed query'), { cause: { code: '23503' } }));
    await expect(makeSeriesMealsThrough('2026-02-01', new Date('2026-01-04T12:00:00Z'))).resolves.toBe(0);
  });

  it('still throws any other database error', async () => {
    insert.mockRejectedValue(Object.assign(new Error('Failed query'), { cause: { code: '57P01' } }));
    await expect(makeSeriesMealsThrough('2026-02-01', new Date('2026-01-04T12:00:00Z'))).rejects.toThrow('Failed query');
  });

  it('counts the meals it makes', async () => {
    insert.mockResolvedValue(undefined);
    await expect(makeSeriesMealsThrough('2026-02-01', new Date('2026-01-04T12:00:00Z'))).resolves.toBeGreaterThan(0);
  });
});
