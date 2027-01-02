/**
 * @jest-environment jsdom
 */

/**
 * Smoke tests for prop-based widgets (ChoresWidget, TasksWidget, ShoppingWidget).
 *
 * These widgets receive all data as props with no internal data-fetching hooks,
 * so they can be rendered without provider setup. Tests verify:
 * - Renders without throwing
 * - Shows empty state when no data provided
 * - Shows loading state when loading=true
 * - Renders items when data is provided
 */

import * as React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import type { Chore } from '@/types';
import type { Task } from '@/types';
import type { ShoppingList } from '@/types';

// ---- shadcn/ui mocks (avoid CSS module / Radix issues in jsdom) ----
jest.mock('@/lib/utils', () => ({ cn: (...c: unknown[]) => c.filter(Boolean).join(' ') }));
jest.mock('@/components/ui', () => ({
  Button: ({ children, onClick, disabled, ...p }: React.PropsWithChildren<React.ButtonHTMLAttributes<HTMLButtonElement>>) =>
    <button onClick={onClick} disabled={disabled} {...p}>{children}</button>,
  Badge: ({ children }: React.PropsWithChildren) => <span>{children}</span>,
  Checkbox: ({ checked, onCheckedChange }: { checked?: boolean; onCheckedChange?: () => void }) =>
    <input type="checkbox" checked={checked} onChange={onCheckedChange} />,
  Progress: ({ value }: { value?: number }) => <div role="progressbar" aria-valuenow={value} />,
  UserAvatar: ({ name }: { name: string }) => <span>{name}</span>,
  DropdownMenu: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuTrigger: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuContent: ({ children }: React.PropsWithChildren) => <div>{children}</div>,
  DropdownMenuItem: ({ children, onClick }: React.PropsWithChildren<{ onClick?: () => void }>) =>
    <div onClick={onClick}>{children}</div>,
}));
jest.mock('@/components/ui/avatar', () => ({
  UserAvatar: ({ name }: { name: string }) => <span>{name}</span>,
}));
jest.mock('@/components/widgets/WidgetContainer', () => ({
  WidgetContainer: ({ children, title }: React.PropsWithChildren<{ title: string }>) =>
    <div data-testid="widget-container"><h2>{title}</h2>{children}</div>,
  WidgetEmpty: ({ message }: { message: string }) =>
    <div data-testid="widget-empty">{message}</div>,
  useWidgetBgOverride: () => null,
}));
// The household zone (#1227); undefined is the device's, as outside a provider.
let mockHouseholdZone: string | undefined;
jest.mock('@/components/providers', () => {
  const actual = jest.requireActual('@/components/providers');
  const { todayKey } = jest.requireActual('@/lib/utils/zonedDate');
  return {
    ...actual,
    useDisplayToday: () => mockHouseholdZone
      ? { today: todayKey(mockHouseholdZone), timeZone: mockHouseholdZone }
      : actual.useDisplayToday(),
  };
});

import { ChoresWidget } from '../ChoresWidget';
import { TasksWidget } from '../TasksWidget';
import { writeStored } from '@/lib/hooks/useStoredValue';
import { ShoppingWidget } from '../ShoppingWidget';
import { MaintenanceWidget } from '../MaintenanceWidget';

// ---- Fixtures ----
const mockChore: Chore = {
  id: 'c1', title: 'Vacuum', category: 'cleaning', frequency: 'weekly',
  pointValue: 5, requiresApproval: false, enabled: true,
  nextDue: '2026-04-10', assignedTo: { id: 'u1', name: 'Alice', color: '#f00' },
  pendingApproval: undefined, customIntervalDays: undefined, lastCompleted: undefined,
  createdAt: '2026-01-01',
};

const mockTask: Task = {
  id: 't1', title: 'Buy milk', priority: 'medium', completed: false,
  dueDate: '2026-04-10',
  assignedTo: { id: 'u1', name: 'Alice', color: '#f00', avatarUrl: null },
};

const mockList: ShoppingList = {
  id: 'l1', name: 'Grocery', sortOrder: 0, createdAt: '2026-01-01', items: [
    { id: 'i1', listId: 'l1', name: 'Apples', checked: false, category: 'produce', quantity: 3, unit: 'kg', notes: '', createdAt: '2026-01-01' },
    { id: 'i2', listId: 'l1', name: 'Milk', checked: true, category: 'dairy', quantity: 1, unit: 'L', notes: '', createdAt: '2026-01-01' },
  ],
};

// ---- ChoresWidget ----
describe('ChoresWidget', () => {
  it('renders without throwing', () => {
    expect(() => render(<ChoresWidget />)).not.toThrow();
  });

  it('shows empty state when no chores', () => {
    render(<ChoresWidget chores={[]} />);
    expect(screen.getByTestId('widget-empty')).toBeTruthy();
  });

  // #1004: what is finished takes less room.
  it('moves a chore ticked today to one slim line after the open ones', () => {
    const { container } = render(<ChoresWidget chores={[
      { ...mockChore, id: 'd1', title: 'Water the plants', nextDue: '2099-01-01', lastCompleted: new Date() },
      { ...mockChore, id: 'o1', title: 'Empty the bins', nextDue: '2020-01-01' },
    ]} />);
    const rows = Array.from(container.querySelectorAll('[role="button"][aria-label^="Complete"]'));
    expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual(['Complete Empty the bins']);
    const done = container.querySelector('[data-chore-finished="d1"]');
    expect(done?.textContent).toContain('Water the plants');
    expect(container.querySelector('.line-through')).toBeNull();
    expect(container.querySelector('[data-chores-all-done]')).toBeNull();
  });

  it('says All done today when every chore is ticked', () => {
    const { container } = render(<ChoresWidget chores={[
      { ...mockChore, id: 'd1', title: 'Water the plants', nextDue: '2099-01-01', lastCompleted: new Date() },
    ]} />);
    expect(container.querySelector('[data-chores-all-done]')?.textContent).toBe('All done today');
    expect(container.querySelector('[data-chore-finished]')).toBeNull();
    expect(container.querySelector('[role="button"][aria-label^="Complete"]')).toBeNull();
  });

  // #1109: a chore or reminder with a time shows it, and Late once its day has gone.
  // #996: a chore for a pet shows the pet's name.
  it('shows the pet a chore is for', () => {
    const { container } = render(<ChoresWidget chores={[{ ...mockChore, pet: { id: 'p1', name: 'Biscuit', color: '#F59E0B' } }]} />);
    expect(container.querySelector('[data-chore-pet="Biscuit"]')?.textContent).toBe('Biscuit');
  });

  it('marks a timed chore Late once its day has gone, and shows the time', () => {
    const { container } = render(<ChoresWidget chores={[
      { ...mockChore, id: 'r1', title: 'Allergy tablet', kind: 'reminder', nextDue: '2020-01-01', nextDueTime: '19:00' },
      { ...mockChore, id: 'r2', title: 'Feed the cat', kind: 'reminder', nextDue: '2099-01-01', nextDueTime: '07:30' },
    ]} />);
    const late = container.querySelectorAll('[data-chore-late]');
    expect(late).toHaveLength(1);
    expect(late[0]!.textContent).toBe('Late · 7:00 PM');
    expect(screen.getByText('7:30 AM')).toBeTruthy();
  });

  // #1227: on the household's clock, whatever zone the device is in. CI runs
  // in UTC, where 19:30 is past 7:00 PM; in Chicago it is 1:30 PM.
  describe('on the household clock (#1227)', () => {
    beforeEach(() => {
      jest.useFakeTimers({ now: new Date(Date.UTC(2026, 10, 12, 19, 30)) });
      mockHouseholdZone = 'America/Chicago';
    });
    afterEach(() => {
      jest.useRealTimers();
      mockHouseholdZone = undefined;
    });

    it('does not call a 7:00 PM reminder Late at 1:30 PM in a Chicago household', () => {
      const { container } = render(<ChoresWidget chores={[
        { ...mockChore, id: 'r1', title: 'Allergy tablet', kind: 'reminder', nextDue: '2026-11-12', nextDueTime: '19:00' },
      ]} />);
      expect(container.querySelector('[data-chore-late]')).toBeNull();
      expect(screen.getByText('7:00 PM')).toBeTruthy();
      expect(screen.getByText('Due today')).toBeTruthy();
    });

    // #1248: the wall is left alone, so nothing redraws the widget; its own
    // clock has to turn a chore Late once the time passes.
    it('turns a chore Late when its time passes, with no new data', () => {
      const { container } = render(<ChoresWidget chores={[
        { ...mockChore, id: 'r1', title: 'Allergy tablet', kind: 'reminder', nextDue: '2026-11-12', nextDueTime: '13:45' },
      ]} />);
      expect(container.querySelector('[data-chore-late]')).toBeNull();
      act(() => { jest.advanceTimersByTime(16 * 60_000); });
      expect(container.querySelector('[data-chore-late]')?.textContent).toBe('Late · 1:45 PM');
    });

    it('says when a pet was fed on the household clock', () => {
      const { container } = render(<ChoresWidget chores={[{
        ...mockChore, pet: { id: 'p1', name: 'Biscuit', color: '#F59E0B' },
        todayTicks: [{ at: new Date(Date.UTC(2026, 10, 12, 13, 40)).toISOString(), by: { name: 'Emma' } }],
      } as Chore]} />);
      expect(container.querySelector('[data-chore-pet-ticks]')?.textContent).toBe('Emma 7:40 AM');
    });
  });

  it('shows loading state', () => {
    render(<ChoresWidget loading={true} />);
    // WidgetContainer handles loading display
    expect(screen.getByTestId('widget-container')).toBeTruthy();
  });

  it('renders chore items', () => {
    render(<ChoresWidget chores={[mockChore]} />);
    expect(screen.getByText('Vacuum')).toBeTruthy();
  });

  it('filters by userId', () => {
    const other: Chore = { ...mockChore, id: 'c2', title: 'Mop', assignedTo: { id: 'u2', name: 'Bob', color: '#00f' } };
    render(<ChoresWidget chores={[mockChore, other]} userId="u2" />);
    expect(screen.queryByText('Vacuum')).toBeNull();
    expect(screen.getByText('Mop')).toBeTruthy();
  });
});

// The rows read the household's tap setting (#1705); leave it unanswered here.
beforeAll(() => { global.fetch = jest.fn(() => new Promise(() => {})) as unknown as typeof fetch; });

// ---- TasksWidget ----
describe('TasksWidget', () => {
  it('renders without throwing', () => {
    expect(() => render(<TasksWidget />)).not.toThrow();
  });

  it('shows empty state when no tasks', () => {
    render(<TasksWidget tasks={[]} />);
    expect(screen.getByTestId('widget-empty')).toBeTruthy();
  });

  it('renders task items', () => {
    render(<TasksWidget tasks={[mockTask]} />);
    expect(screen.getByText('Buy milk')).toBeTruthy();
  });

  it('hides completed tasks by default', () => {
    const done: Task = { ...mockTask, id: 't2', title: 'Done task', completed: true };
    render(<TasksWidget tasks={[mockTask, done]} showCompleted={false} />);
    expect(screen.getByText('Buy milk')).toBeTruthy();
    expect(screen.queryByText('Done task')).toBeNull();
  });

  it('shows completed tasks when showCompleted=true', () => {
    const done: Task = { ...mockTask, id: 't2', title: 'Done task', completed: true };
    render(<TasksWidget tasks={[mockTask, done]} showCompleted={true} />);
    expect(screen.getByText('Done task')).toBeTruthy();
  });

  it('crosses a task off with a tap on the row, and edits only from the pencil', () => {
    const onTaskToggle = jest.fn();
    const onTaskClick = jest.fn();
    render(<TasksWidget tasks={[mockTask]} onTaskToggle={onTaskToggle} onTaskClick={onTaskClick} />);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);

    fireEvent.click(screen.getByText('Buy milk'));
    expect(onTaskToggle).toHaveBeenCalledWith('t1', true);
    expect(onTaskClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Edit task' }));
    expect(onTaskClick).toHaveBeenCalledTimes(1);
    expect(onTaskToggle).toHaveBeenCalledTimes(1);
  });

  // #1705: the household can keep a tap on the row from completing it.
  describe('with Tap a task to complete it off', () => {
    beforeEach(() => writeStored('prism:tap-completes-task', 'false'));
    afterEach(() => writeStored('prism:tap-completes-task', null));

    it('completes only from the checkbox, and a tap on the row opens the task', () => {
      const onTaskToggle = jest.fn();
      const onTaskClick = jest.fn();
      render(<TasksWidget tasks={[mockTask]} onTaskToggle={onTaskToggle} onTaskClick={onTaskClick} />);

      fireEvent.click(screen.getByText('Buy milk'));
      expect(onTaskToggle).not.toHaveBeenCalled();
      expect(onTaskClick).toHaveBeenCalledTimes(1);

      fireEvent.click(screen.getByRole('checkbox', { name: 'Complete Buy milk' }));
      expect(onTaskToggle).toHaveBeenCalledWith('t1', true);
      expect(onTaskClick).toHaveBeenCalledTimes(1);
    });

    it('has no checkbox where nothing can be ticked', () => {
      render(<TasksWidget tasks={[mockTask]} />);
      expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    });
  });

  // #1445: the widget caps its list, so the order decides what is seen.
  describe('order under the cap', () => {
    const dayKey = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };
    const task = (id: string, title: string, priority: Task['priority'], dueDate?: string): Task =>
      ({ ...mockTask, id, title, priority, dueDate });
    const shownTitles = () =>
      ['Water the ferns', 'Return library books', 'Plan the bake sale', 'Fix the gate latch', 'Sort the recycling', 'Order printer ink']
        .filter((t) => screen.queryByText(t) !== null);

    it('an overdue medium task is shown ahead of future high-priority tasks', () => {
      const future = [1, 2, 3].map((n) => task(`h${n}`, ['Plan the bake sale', 'Fix the gate latch', 'Sort the recycling'][n - 1]!, 'high', dayKey(n * 5)));
      const overdue = task('late', 'Water the ferns', 'medium', dayKey(-4));
      render(<TasksWidget tasks={[...future, overdue]} maxTasks={3} />);
      expect(screen.getByText('Water the ferns')).toBeTruthy();
      expect(screen.getByText('+1 more tasks')).toBeTruthy();
    });

    it('overdue first, then priority, then due date with undated tasks last', () => {
      const { container } = render(
        <TasksWidget
          maxTasks={6}
          tasks={[
            task('a', 'Order printer ink', 'medium'),
            task('b', 'Sort the recycling', 'medium', dayKey(3)),
            task('c', 'Fix the gate latch', 'high', dayKey(10)),
            task('d', 'Plan the bake sale', 'high', dayKey(2)),
            task('e', 'Return library books', 'low', dayKey(-1)),
            task('f', 'Water the ferns', 'medium', dayKey(-6)),
          ]}
        />,
      );
      const text = container.textContent ?? '';
      const order = shownTitles().sort((x, y) => text.indexOf(x) - text.indexOf(y));
      expect(order).toEqual([
        'Water the ferns',
        'Return library books',
        'Plan the bake sale',
        'Fix the gate latch',
        'Sort the recycling',
        'Order printer ink',
      ]);
    });
  });

  it('a done task is crossed out', () => {
    const done: Task = { ...mockTask, completed: true };
    render(<TasksWidget tasks={[done]} showCompleted />);
    expect(screen.getByText('Buy milk').className).toContain('line-through');
  });
});

describe('ChoresWidget tap to complete', () => {
  it('completes a chore with a tap on the row, and edits only from the pencil', () => {
    const onChoreComplete = jest.fn();
    const onChoreClick = jest.fn();
    render(<ChoresWidget chores={[mockChore]} onChoreComplete={onChoreComplete} onChoreClick={onChoreClick} />);
    expect(screen.queryByRole('button', { name: 'Mark as complete' })).toBeNull();

    fireEvent.click(screen.getByText('Vacuum'));
    expect(onChoreComplete).toHaveBeenCalledWith('c1');
    expect(onChoreClick).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Edit chore' }));
    expect(onChoreClick).toHaveBeenCalledTimes(1);
    expect(onChoreComplete).toHaveBeenCalledTimes(1);
  });
});

// ---- ShoppingWidget ----
describe('ShoppingWidget', () => {
  it('renders without throwing', () => {
    expect(() => render(<ShoppingWidget />)).not.toThrow();
  });

  it('shows empty state when no lists', () => {
    render(<ShoppingWidget lists={[]} />);
    expect(screen.getByTestId('widget-empty')).toBeTruthy();
  });

  it('renders shopping items', () => {
    render(<ShoppingWidget lists={[mockList]} showChecked />);
    expect(screen.getByText('Apples')).toBeTruthy();
    expect(screen.getByText('Milk')).toBeTruthy();
  });

  it('renders progress bar when items exist', () => {
    render(<ShoppingWidget lists={[mockList]} />);
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });
});

// ---- MaintenanceWidget (#1444) ----
describe('MaintenanceWidget', () => {
  const { todayKey, addDaysToKey } = jest.requireActual('@/lib/utils/zonedDate');
  const realFetch = global.fetch;
  const serve = (reminders: unknown[]) => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ reminders }) }) as unknown as typeof fetch;
  };
  beforeEach(() => { mockHouseholdZone = 'UTC'; });
  afterEach(() => { mockHouseholdZone = undefined; global.fetch = realFetch; });

  it('lists overdue and due-soon reminders, soonest first, and leaves later ones out', async () => {
    const today = todayKey('UTC');
    serve([
      { id: 'm1', title: 'Rotate the tyres', nextDue: addDaysToKey(today, 5) },
      { id: 'm2', title: 'Service the boiler', nextDue: addDaysToKey(today, 90) },
      { id: 'm3', title: 'Swap the water filter', nextDue: addDaysToKey(today, -2) },
    ]);
    render(<MaintenanceWidget />);
    expect(await screen.findByText('Swap the water filter')).toBeTruthy();
    expect(screen.getByText('Overdue by 2 days')).toBeTruthy();
    expect(screen.getByText('Due in 5 days')).toBeTruthy();
    expect(screen.queryByText('Service the boiler')).toBeNull();
    const rows = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toContain('Swap the water filter');
  });

  it('shows the empty state when nothing is due soon', async () => {
    serve([]);
    render(<MaintenanceWidget />);
    expect((await screen.findByTestId('widget-empty')).textContent).toBe('Nothing due soon');
  });
});
