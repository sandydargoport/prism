/**
 * @jest-environment jsdom
 */

/**
 * Shopping mode is the list to shop from (#1312). The list used to render only
 * outside Manage and outside Shopping mode, so Shopping mode fell through to
 * Manage's category rows (rename, emoji, show, remove, Add category).
 */
import React from 'react';
import { render, fireEvent, screen, waitFor, within, act } from '@testing-library/react';
import type { ShoppingItem, ShoppingList } from '@/types';

const mockToggle = jest.fn();
const mockEdit = jest.fn();

const items: ShoppingItem[] = [
  { id: 'i1', listId: 'l1', name: 'Pears', category: 'produce', checked: false, createdAt: '2026-01-01' },
  { id: 'i2', listId: 'l1', name: 'Oat milk', category: 'dairy', checked: false, createdAt: '2026-01-01' },
  { id: 'i3', listId: 'l1', name: 'Rye bread', category: 'bakery', checked: true, createdAt: '2026-01-01' },
];
let mockShowChecked = true;
let mockLoading = false;
let mockPageAdd: (() => void) | null = null;
const list = { id: 'l1', name: 'Weekend groceries', sortOrder: 0, createdAt: '2026-01-01', items } as ShoppingList;
const categories = [
  { id: 'produce', name: 'Produce', emoji: '🥬', color: '#22C55E' },
  { id: 'dairy', name: 'Dairy', emoji: '🥛', color: '#3B82F6' },
];

const mockAddItem = jest.fn(async (..._args: unknown[]) => ({}));
jest.mock('../useShoppingViewData', () => ({
  useShoppingViewData: () => ({
    lists: [list], loading: mockLoading, error: null, refreshLists: jest.fn(), familyMembers: [],
    requireAuth: jest.fn(), apiAddItem: (...a: unknown[]) => mockAddItem(...a),
    activeListId: 'l1', setActiveListId: jest.fn(),
    showChecked: mockShowChecked, setShowChecked: jest.fn(),
    showAddItemModal: false, setShowAddItemModal: jest.fn(),
    editingItem: null, setEditingItem: jest.fn(),
    showListModal: false, setShowListModal: jest.fn(),
    editingList: null, setEditingList: jest.fn(),
    activeList: list, filteredItems: {},
    toggleItem: (id: string) => mockToggle(id), deleteItem: jest.fn(),
    totalItems: 3, checkedItems: 1, progress: 0,
  }),
}));
jest.mock('@/lib/hooks/useShoppingCategories', () => ({
  useShoppingCategories: () => ({
    categories,
    addCategory: jest.fn(), removeCategory: jest.fn(), reorderCategories: jest.fn(), updateCategory: jest.fn(),
    getCategoryEmoji: () => '🛒', getCategoryColor: () => '#888888',
  }),
}));
jest.mock('../useShoppingScanFlow', () => ({
  useShoppingScanFlow: () => ({ scan: null, clearScan: jest.fn(), handleCameraScan: jest.fn(), handleListChosen: jest.fn(), doAdd: jest.fn() }),
}));
jest.mock('../useShoppingDragReorder', () => ({
  useShoppingDragReorder: () => ({
    draggedCategory: null, handleDragStart: jest.fn(), handleDragOver: jest.fn(), handleDragEnd: jest.fn(),
    startTouchDrag: jest.fn(), moveTouchDrag: jest.fn(), endTouchDrag: jest.fn(),
  }),
}));
jest.mock('../useShoppingCelebration', () => ({ useShoppingCelebration: () => ({ showCelebration: false, setShowCelebration: jest.fn() }) }));
jest.mock('../useShoppingCrudHandlers', () => ({
  useShoppingCrudHandlers: () => ({
    handleAddItem: jest.fn(), handleNewList: jest.fn(), handleEditItem: (item: ShoppingItem) => mockEdit(item), handleDeleteItem: jest.fn(),
    handleSaveNewItem: jest.fn(), handleUpdateItem: jest.fn(), handleSaveList: jest.fn(), handleDeleteList: jest.fn(),
  }),
}));
// A phone: Shopping mode is in the page's menu, as in the report.
let mockIsMobile = true;
jest.mock('@/lib/hooks/useIsMobile', () => ({ useIsMobile: () => mockIsMobile }));
jest.mock('@/lib/hooks/useSwipeNavigation', () => ({ useSwipeNavigation: () => undefined }));
jest.mock('@/lib/hooks/usePageAdd', () => ({ usePageAdd: (_label: string, run: () => void) => { mockPageAdd = run; } }));
jest.mock('@/lib/hooks/useConfirmDialog', () => ({ useConfirmDialog: () => ({ confirm: jest.fn(), dialogProps: {} }) }));
jest.mock('@/components/ui/confirm-dialog', () => ({ ConfirmDialog: () => null }));
jest.mock('@/components/ui/use-toast', () => ({ toast: jest.fn() }));
jest.mock('@/components/layout', () => ({
  PageWrapper: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  UndoButton: () => null,
  SubpageHeader: ({ actions, overflow }: { actions?: React.ReactNode; overflow?: Array<{ label: string; onClick: () => void }> }) => (
    <header>
      {actions}
      {overflow?.map((o) => <button key={o.label} type="button" onClick={o.onClick}>{o.label}</button>)}
    </header>
  ),
}));
jest.mock('next/dynamic', () => () => () => null);
jest.mock('@/app/shopping/ItemModal', () => ({ ItemModal: () => null }));
jest.mock('@/app/shopping/ListModal', () => ({ ListModal: () => null }));
jest.mock('@/app/shopping/ShoppingCelebration', () => ({ ShoppingCelebration: () => null }));
jest.mock('@/app/shopping/ScanFlowSheet', () => ({ ScanFlowSheet: () => null }));
jest.mock('@/app/shopping/KrogerCartModal', () => ({ KrogerCartModal: () => null }));

import { ShoppingView } from '../ShoppingView';

beforeEach(() => { jest.clearAllMocks(); mockIsMobile = true; mockShowChecked = true; mockLoading = false; mockPageAdd = null; });

function expectTheListToShopFrom(container: HTMLElement) {
  const calm = container.querySelector<HTMLElement>('[data-shopping-calm]');
  expect(calm).not.toBeNull();
  expect(within(calm!).getByText('Pears')).toBeTruthy();
  expect(within(calm!).getByText('Oat milk')).toBeTruthy();
  // None of Manage: no category rows, no Add category, no Reset.
  expect(container.querySelector('[data-shopping-manage-view]')).toBeNull();
  expect(container.querySelectorAll('[data-shopping-manage-row]')).toHaveLength(0);
  expect(screen.queryByRole('button', { name: /Add category/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /Rename Produce/ })).toBeNull();
  // Tick-only rows: no pencil; the add field stays for something remembered in the aisle.
  expect(calm!.querySelectorAll('[data-shopping-edit]')).toHaveLength(0);
  expect(calm!.querySelector('[data-shopping-add]')).not.toBeNull();
}

describe('Shopping mode', () => {
  it('shows the items to tick and none of the Manage rows', async () => {
    const { container } = render(<ShoppingView />);
    fireEvent.click(screen.getByRole('button', { name: 'Shopping mode' }));
    expect(screen.getByTitle('Exit shopping mode')).toBeTruthy();
    expectTheListToShopFrom(container);

    // A tap on the row ticks the item.
    fireEvent.click(screen.getByText('Pears'));
    await waitFor(() => expect(mockToggle).toHaveBeenCalledWith('i1'));
    expect(mockEdit).not.toHaveBeenCalled();
  });

  it('entered from Manage, still shows the list, and leaving goes back to Manage', () => {
    const { container } = render(<ShoppingView />);
    fireEvent.click(container.querySelector<HTMLElement>('[data-shopping-manage]')!);
    expect(container.querySelector('[data-shopping-manage-view]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Shopping mode' }));
    expectTheListToShopFrom(container);

    fireEvent.click(screen.getByTitle('Exit shopping mode'));
    expect(container.querySelector('[data-shopping-manage-view]')).not.toBeNull();
  });

  it('outside Shopping mode the list keeps its pencils', () => {
    const { container } = render(<ShoppingView />);
    const calm = container.querySelector<HTMLElement>('[data-shopping-calm]')!;
    expect(calm.querySelectorAll('[data-shopping-edit]')).toHaveLength(2);
    fireEvent.click(within(calm).getByRole('button', { name: 'Edit Pears' }));
    expect(mockEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'i1' }));
  });
});

describe('Hide Checked Items', () => {
  it('shown, the list has its Checked off section; hidden, it is gone', () => {
    const shown = render(<ShoppingView />);
    expect(shown.container.querySelector('[data-shopping-cart]')).not.toBeNull();
    expect(within(shown.container.querySelector<HTMLElement>('[data-shopping-cart]')!).getByText('Checked off (1)')).toBeTruthy();
    shown.unmount();

    mockShowChecked = false;
    const hidden = render(<ShoppingView />);
    expect(hidden.container.querySelector('[data-shopping-cart]')).toBeNull();
    expect(screen.queryByText(/Checked off/)).toBeNull();
    // The items still to buy stay.
    expect(screen.getByText('Pears')).toBeTruthy();
  });
});

describe("the phone's round Add (#1434)", () => {
  it('tapped while the lists are loading, focuses the add field once the list is there', () => {
    mockLoading = true;
    const { container, rerender } = render(<ShoppingView />);
    expect(container.querySelector('[data-shopping-add]')).toBeNull();
    act(() => mockPageAdd!());

    mockLoading = false;
    rerender(<ShoppingView />);
    const field = container.querySelector('[data-shopping-add]');
    expect(field).not.toBeNull();
    expect(document.activeElement).toBe(field);
  });

  it('tapped in Manage, leaves Manage and focuses the add field', () => {
    const { container } = render(<ShoppingView />);
    fireEvent.click(container.querySelector<HTMLElement>('[data-shopping-manage]')!);
    expect(container.querySelector('[data-shopping-add]')).toBeNull();
    act(() => mockPageAdd!());
    expect(container.querySelector('[data-shopping-manage-view]')).toBeNull();
    expect(document.activeElement).toBe(container.querySelector('[data-shopping-add]'));
  });

  it('asks once: a later render does not pull focus back to the field', () => {
    mockLoading = true;
    const { container, rerender } = render(<ShoppingView />);
    act(() => mockPageAdd!());
    mockLoading = false;
    rerender(<ShoppingView />);
    (document.activeElement as HTMLElement).blur();
    rerender(<ShoppingView />);
    expect(document.activeElement).not.toBe(container.querySelector('[data-shopping-add]'));
  });
});

describe('the list pills on a wide screen', () => {
  it('count only the items still to buy, not the checked-off ones', () => {
    mockIsMobile = false;
    const { container } = render(<ShoppingView />);
    const pill = container.querySelector<HTMLElement>('[data-shopping-list-pill]')!;
    // Three items, one checked off: two left to buy.
    expect(pill.textContent).toBe('Weekend groceries2');
  });
});

describe('Adding an item (#1585)', () => {
  it('has an Add button to tap, so adding does not need the keyboard Enter', async () => {
    const { container } = render(<ShoppingView />);
    const field = container.querySelector<HTMLInputElement>('[data-shopping-add]')!;
    const button = screen.getByRole('button', { name: 'Add to the list' });
    expect(button).toHaveProperty('disabled', true);
    fireEvent.change(field, { target: { value: 'Bread' } });
    expect(button).toHaveProperty('disabled', false);
    fireEvent.click(button);
    await waitFor(() => expect(mockAddItem).toHaveBeenCalledWith('l1', { name: 'Bread', category: 'other' }));
  });
});
