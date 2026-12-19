/**
 * @jest-environment jsdom
 */
/**
 * The birthday nudge's Not now (#911) is kept on the screen, as a one-way
 * digest: the browser's storage holds neither which birthday nor its day.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { QuietLines } from '../QuietLines';
import type { BirthdayLike } from '@/lib/today/quietLines';

jest.mock('@/components/providers', () => ({
  useTimeFormat: () => ({ timeFormat: '12h', displayTimezone: 'America/Chicago' }),
  useAuth: () => ({ requireAuth: async () => null }),
}));
jest.mock('@/components/ui/use-toast', () => ({ toast: jest.fn() }));

const KEY = 'prism-nudge-put-off';
/** Where a put-off was kept before, as the birthday's id and its day. */
const OLD_KEY = 'prism-birthday-nudge-put-off';
// Monday 9 am in Chicago; the birthday is on Friday.
const NOW = new Date('2026-11-23T15:00:00Z');
const ID = 'birthday-grandpa-joe';
const DAY = '2026-11-27';
const grandpa = (nextBirthday = DAY): BirthdayLike =>
  ({ id: ID, name: 'Grandpa Joe', eventType: 'birthday', age: 80, daysUntil: 4, nextBirthday });

const show = (b = grandpa()) => render(<QuietLines chores={[]} lists={[]} birthdays={[b]} now={NOW} />);
const nudge = () => document.querySelector('[data-today-nudge]');
const kept = () => localStorage.getItem(KEY) ?? '';
/** Everything this screen has in storage, under any key. */
const everything = () => Object.keys(localStorage).map((k) => `${k}=${localStorage.getItem(k)}`).join('\n');

beforeEach(() => localStorage.clear());

describe('putting off the birthday nudge', () => {
  it('keeps neither the birthday nor its day in storage, and holds after a reload', () => {
    const first = show();
    expect(nudge()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(nudge()).toBeNull();

    expect(JSON.parse(kept())).toHaveLength(1);
    expect(everything()).not.toContain(ID);
    expect(everything()).not.toContain('11-27');

    first.unmount();
    const again = show();
    // Still put off after a reload.
    expect(nudge()).toBeNull();
    again.unmount();

    // Next year's birthday is a new one, so it is offered again.
    show(grandpa('2027-11-27'));
    expect(nudge()).not.toBeNull();
  });

  it('a put-off kept as the birthday and its day still holds, and is encoded when read', () => {
    localStorage.setItem(OLD_KEY, JSON.stringify([`${ID}:${DAY}`]));
    show();
    expect(nudge()).toBeNull();
    expect(localStorage.getItem(OLD_KEY)).toBeNull();
    expect(JSON.parse(kept())).toHaveLength(1);
    expect(everything()).not.toContain(ID);
    expect(everything()).not.toContain('11-27');
  });
});

describe('the tasks line (#1498)', () => {
  const task = (id: string, dueDate: string | null, completed = false) =>
    ({ id, title: `Task ${id}`, completed, dueDate, assignedTo: null });

  it('counts tasks due today or overdue, not later, undated or done ones, and a ring ticks one', () => {
    const onTickTask = jest.fn();
    render(<QuietLines chores={[]} lists={[]} birthdays={[]} now={NOW} onTickTask={onTickTask}
      tasks={[task('a', '2026-11-23'), task('b', '2026-11-20'), task('c', '2026-11-24'), task('d', null), task('e', '2026-11-23', true)]} />);
    const line = document.querySelector('[data-today-tasks]');
    expect(line?.querySelectorAll('[data-today-task-ring]')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Complete Task b' }));
    expect(onTickTask).toHaveBeenCalledWith('b');
  });

  it('says nothing when no task is due', () => {
    render(<QuietLines chores={[]} lists={[]} birthdays={[]} now={NOW} tasks={[task('c', '2026-11-24')]} />);
    expect(document.querySelector('[data-today-tasks]')).toBeNull();
  });
});

// #1004: what is finished takes less room. Once every chore is ticked today,
// the rings give way to one slim line.
describe('chores done today', () => {
  const chore = { id: 'c1', title: 'Water the plants', enabled: true };
  it('says All done today when every chore was ticked today', () => {
    render(<QuietLines chores={[{ ...chore, nextDue: '2026-11-24', lastCompleted: '2026-11-23T14:00:00Z' }]} lists={[]} birthdays={[]} now={NOW} />);
    expect(document.querySelector('[data-today-chores-done]')?.textContent).toBe('All done today');
    expect(document.querySelector('[data-today-ring]')).toBeNull();
  });
  it('shows rings, not the line, while a chore is left', () => {
    render(<QuietLines chores={[
      { ...chore, nextDue: '2026-11-24', lastCompleted: '2026-11-23T14:00:00Z' },
      { ...chore, id: 'c2', title: 'Empty the bins', nextDue: '2026-11-23' },
    ]} lists={[]} birthdays={[]} now={NOW} />);
    expect(document.querySelector('[data-today-chores-done]')).toBeNull();
    expect(document.querySelectorAll('[data-today-ring]')).toHaveLength(1);
  });
  it('says nothing for a chore last ticked on an earlier day', () => {
    render(<QuietLines chores={[{ ...chore, nextDue: '2026-11-24', lastCompleted: '2026-11-20T14:00:00Z' }]} lists={[]} birthdays={[]} now={NOW} />);
    expect(document.querySelector('[data-today-chores-done]')).toBeNull();
  });
});
