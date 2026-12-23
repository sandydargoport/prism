/**
 * @jest-environment jsdom
 */

/**
 * Copy a chore (#1610): from a chore's edit form, Copy keeps every field and
 * saves it as a new chore; the original is left as it was.
 */
import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ChoreModal } from '../ChoreModal';
import type { Chore } from '@/types';

jest.mock('@/lib/hooks/useChoreCategories', () => ({ useChoreCategories: () => ({ categories: [] }) }));
jest.mock('@/lib/hooks/usePets', () => ({ usePets: () => ({ pets: [], refresh: jest.fn() }) }));

const chore = {
  id: 'c1',
  title: 'Feed the fish',
  category: 'pets',
  frequency: 'weekly',
  pointValue: 7,
  requiresApproval: false,
  enabled: true,
  assignedTo: { id: 'ava', name: 'Ava', color: '#f00' },
  lastCompleted: '2026-12-01',
  createdAt: '2026-01-01',
} as unknown as Chore;
const members = [{ id: 'ava', name: 'Ava', color: '#f00', role: 'child' }] as never;

it('Copy saves the same chore as a new one, and leaves the original alone', () => {
  const onSave = jest.fn();
  const onSaveCopy = jest.fn();
  render(<ChoreModal chore={chore} onClose={jest.fn()} onSave={onSave} onSaveCopy={onSaveCopy} familyMembers={members} />);
  fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
  expect(screen.getByText('Copy Chore')).toBeTruthy();
  expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add Chore' }));
  expect(onSave).not.toHaveBeenCalled();
  expect(onSaveCopy).toHaveBeenCalledWith(expect.objectContaining({
    title: 'Feed the fish', category: 'pets', frequency: 'weekly', pointValue: 7,
    requiresApproval: false, assignedTo: expect.objectContaining({ id: 'ava' }), lastCompleted: undefined,
  }));
});

it('shows no Copy when the form is adding a new chore', () => {
  render(<ChoreModal onClose={jest.fn()} onSave={jest.fn()} onSaveCopy={jest.fn()} familyMembers={members} />);
  expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull();
});
