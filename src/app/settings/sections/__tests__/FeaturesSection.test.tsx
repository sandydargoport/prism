/**
 * @jest-environment jsdom
 */
/**
 * Settings → Features decides the dock. A change reaches the dock on the same
 * screen at once (#1172), and a switched-off page does not hold one of the
 * five places (#1173).
 */
import { render, screen, fireEvent, act, renderHook, waitFor } from '@testing-library/react';
import { FeaturesSection } from '../FeaturesSection';
import { useHiddenPages } from '@/lib/hooks/useHiddenPages';
import { dockLayout, DOCK_SIZE_NARROW } from '@/lib/constants/dock';
import { ALL_NAV_ITEMS } from '@/lib/constants/navItems';

let saved: { hiddenPages: string[]; dockPages: string[] | null };

beforeEach(() => {
  window.localStorage.clear();
  saved = { hiddenPages: [], dockPages: null };
  global.fetch = jest.fn(async (_url: unknown, init?: RequestInit) => {
    if (init?.method === 'PATCH') return { ok: true, json: async () => ({}) } as Response;
    return {
      ok: true,
      json: async () => ({ settings: { hiddenPages: saved.hiddenPages, dockPages: saved.dockPages } }),
    } as Response;
  }) as jest.Mock;
});

const box = (href: string) => document.querySelector(`[data-dock-choice="${href}"]`) as HTMLInputElement;

describe('Settings → Features and the dock', () => {
  it('tells the dock on the same screen at once (#1172)', async () => {
    saved.dockPages = ['/', '/calendar', '/tasks'];
    const dock = renderHook(() => useHiddenPages());
    render(<FeaturesSection />);
    await waitFor(() => expect(box('/tasks')).toBeTruthy());
    await waitFor(() => expect(dock.result.current.dockPages).toEqual(['/', '/calendar', '/tasks']));

    act(() => { fireEvent.click(box('/tasks')); });
    expect(dock.result.current.dockPages).toEqual(['/', '/calendar']);

    act(() => { fireEvent.click(screen.getAllByRole('switch')[0]!); });
    expect(dock.result.current.hiddenPages).toHaveLength(1);
  });

  it('lets a fifth page be chosen when one of five is switched off (#1173)', async () => {
    saved.dockPages = ['/', '/calendar', '/tasks', '/chores', '/goals', '/shopping'];
    saved.hiddenPages = ['/goals'];
    render(<FeaturesSection />);
    await waitFor(() => expect(box('/meals')).toBeTruthy());

    expect(box('/goals').checked).toBe(false);
    expect(box('/meals').disabled).toBe(false);
    act(() => { fireEvent.click(box('/meals')); });
    expect(box('/meals').checked).toBe(true);
    expect(box('/recipes').disabled).toBe(true);
  });

  it('moves a page along the dock with the arrows, keeping a switched-off page (#1174)', async () => {
    saved.dockPages = ['/', '/calendar', '/goals', '/tasks', '/chores'];
    saved.hiddenPages = ['/goals'];
    const dock = renderHook(() => useHiddenPages());
    render(<FeaturesSection />);
    await waitFor(() => expect(screen.getByTestId('dock-order')).toBeTruthy());
    const order = () => Array.from(document.querySelectorAll('[data-dock-order]')).map((e) => e.getAttribute('data-dock-order'));
    expect(order()).toEqual(['/calendar', '/tasks', '/chores']);
    expect((screen.getByLabelText('Move Calendar earlier') as HTMLButtonElement).disabled).toBe(true);

    act(() => { fireEvent.click(screen.getByLabelText('Move Chores earlier')); });
    expect(order()).toEqual(['/calendar', '/chores', '/tasks']);
    act(() => { fireEvent.click(screen.getByLabelText('Move Calendar later')); });
    expect(order()).toEqual(['/chores', '/calendar', '/tasks']);
    expect(dock.result.current.dockPages).toEqual(['/', '/chores', '/goals', '/calendar', '/tasks']);
  });

  it('says how many of the listed pages stay on a phone dock (#1174)', async () => {
    saved.dockPages = ['/', '/calendar', '/tasks', '/chores', '/shopping', '/meals'];
    render(<FeaturesSection />);
    await waitFor(() => expect(screen.getByTestId('dock-order')).toBeTruthy());
    const listed = Array.from(document.querySelectorAll('[data-dock-order]')).map((e) => e.getAttribute('data-dock-order')!);
    const { dock } = dockLayout(ALL_NAV_ITEMS, listed, DOCK_SIZE_NARROW);
    const onPhone = dock.filter((i) => i.href !== '/').length;
    const ordinals = ['', 'first', 'second', 'third', 'fourth', 'fifth'];
    expect(screen.getByText(new RegExp(`pages past the ${ordinals[onPhone]} place move into More`))).toBeTruthy();
  });
});
