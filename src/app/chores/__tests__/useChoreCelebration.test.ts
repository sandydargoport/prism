/**
 * @jest-environment jsdom
 */
/**
 * The plane flies when someone finishes their own last chore of the day. It
 * used to wait for every chore in their column, a weekly one due another day
 * included, and played only under Manage, grouped by person.
 */
import { act, renderHook } from '@testing-library/react';
import { useChoreCelebration } from '../useChoreCelebration';
import type { Chore } from '@/types';

const NOW = new Date(2026, 10, 12, 18, 0);
const TODAY = '2026-11-12';
const alex = { id: 'u-alex', name: 'Alex', color: '#2563eb' };
const emma = { id: 'u-emma', name: 'Emma', color: '#10b981' };
const chore = (id: string, over: Partial<Chore> = {}): Chore => ({
  id, title: id, category: 'other', frequency: 'daily', enabled: true, requiresApproval: false,
  pointValue: 0, createdAt: new Date(2026, 10, 1), nextDue: TODAY, assignedTo: emma, ...over,
} as Chore);

const saved = async () => true;
function setup(chores: Chore[]) {
  const view = renderHook(({ list }) => useChoreCelebration(list, NOW), { initialProps: { list: chores } });
  const tick = (c: Chore, save: () => Promise<boolean> = saved) =>
    act(async () => { await view.result.current.celebrateAfter(c, save); });
  return { ...view, tick, who: () => view.result.current.celebrating?.name ?? null };
}

it("celebrates a person's own last chore, whatever others still have to do", async () => {
  const mine = chore('dishes');
  const { tick, who } = setup([mine, chore('bins', { assignedTo: alex })]);
  await tick(mine);
  expect(who()).toBe('Emma');
});

it('waits while they have another chore due today, late ones included', async () => {
  const mine = chore('dishes');
  const { tick, who } = setup([mine, chore('bed', { nextDue: '2026-11-10' })]);
  await tick(mine);
  expect(who()).toBeNull();
});

it('does not wait for a chore due another day, switched off, or waiting for a parent', async () => {
  const mine = chore('dishes');
  const { tick, who } = setup([
    mine,
    chore('mow', { frequency: 'weekly', nextDue: '2026-11-15' }),
    chore('old', { enabled: false }),
    chore('room', { pendingApproval: { completionId: 'x', completedBy: emma } } as Partial<Chore>),
  ]);
  await tick(mine);
  expect(who()).toBe('Emma');
});

it('celebrates two quick ticks before the list is read again', async () => {
  const [a, b] = [chore('dishes'), chore('bed')];
  const { tick, who } = setup([a, b]);
  await tick(a);
  expect(who()).toBeNull();
  await tick(b);
  expect(who()).toBe('Emma');
});

it('counts a chore again once Undo has brought it back', async () => {
  const [a, b] = [chore('dishes'), chore('bed')];
  const { tick, who, rerender } = setup([a, b]);
  await tick(a);
  rerender({ list: [b] });
  rerender({ list: [a, b] });
  await tick(b);
  expect(who()).toBeNull();
});

it('waits for the last tick of a chore done twice a day', async () => {
  const once = chore('feed', { timesPerDay: 2, doneToday: 0 });
  const { tick, who, rerender } = setup([once]);
  await tick(once);
  expect(who()).toBeNull();
  const twice = chore('feed', { timesPerDay: 2, doneToday: 1 });
  rerender({ list: [twice] });
  await tick(twice);
  expect(who()).toBe('Emma');
});

it("stays quiet for a cancelled tick, nobody's chore, and one done ahead of its day", async () => {
  const mine = chore('dishes');
  const anyone = chore('bins', { assignedTo: undefined });
  const early = chore('bath', { nextDue: '2026-11-13', assignedTo: alex });
  const { tick, who } = setup([mine, anyone, early]);
  await tick(mine, async () => false);
  await tick(anyone);
  await tick(early);
  expect(who()).toBeNull();
});
