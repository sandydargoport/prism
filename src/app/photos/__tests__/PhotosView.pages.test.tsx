/**
 * @jest-environment jsdom
 */

/**
 * Photos come in numbered pages instead of Load more (#1613), and Select all
 * asks the server for every photo matching the filters, on every page.
 */
import React from 'react';
import { render, fireEvent, waitFor, screen } from '@testing-library/react';

const mockUsePhotos = jest.fn();
jest.mock('@/lib/hooks/usePhotos', () => ({ usePhotos: (o: unknown) => mockUsePhotos(o) }));
jest.mock('@/components/ui/use-toast', () => ({ toast: jest.fn() }));
jest.mock('@/components/providers', () => ({ useAuth: () => ({ requireAuth: jest.fn() }) }));
jest.mock('@/components/layout/WallpaperBackground', () => ({ useAutoOrientationSetting: () => ({ enabled: false }) }));
jest.mock('@/lib/hooks/useIsMobile', () => ({ useIsMobile: () => false }));
jest.mock('@/lib/hooks/useConfirmDialog', () => ({ useConfirmDialog: () => ({ confirm: jest.fn(), dialogProps: {} }) }));
jest.mock('@/components/ui/confirm-dialog', () => ({ ConfirmDialog: () => null }));
jest.mock('@/components/layout', () => ({
  PageWrapper: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SubpageHeader: ({ actions }: { actions: React.ReactNode }) => <div>{actions}</div>,
  FilterBar: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  FilterDropdown: ({ label, onSelectionChange, options }: {
    label: string; onSelectionChange: (s: Set<string>) => void; options: { value: string }[];
  }) => <button onClick={() => onSelectionChange(new Set([options[0]!.value]))}>{label}</button>,
}));
jest.mock('@/components/photos/PhotoUpload', () => ({ PhotoUpload: () => null }));
jest.mock('@/components/photos/SlideshowCore', () => ({ SlideshowCore: () => null }));
jest.mock('@/components/photos/PhotoLightbox', () => ({ PhotoLightbox: () => null }));
jest.mock('@/components/photos/PhotoGallery', () => ({ PhotoGallery: () => null }));

import { PhotosView, pageNumbers } from '../PhotosView';

const photo = (id: string) => ({ id, usage: 'gallery', orientation: 'landscape' });
beforeEach(() => {
  mockUsePhotos.mockReset();
  mockUsePhotos.mockImplementation(() => ({
    photos: [photo('p1'), photo('p2')], loading: false, error: null, total: 120,
    refresh: jest.fn(), updateUsage: jest.fn(),
  }));
});

it('shows numbered pages and asks for the page picked', () => {
  const { container } = render(<PhotosView />);
  const list = container.querySelector('[data-photos-scroll]') as HTMLElement;
  list.scrollTo = jest.fn();
  expect(screen.queryByText('Load More')).toBeNull();
  expect(mockUsePhotos).toHaveBeenLastCalledWith(expect.objectContaining({ page: 0, limit: 50 }));
  fireEvent.click(screen.getByRole('button', { name: '3' }));
  expect(mockUsePhotos).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }));
  expect(list.scrollTo).toHaveBeenCalledWith({ top: 0 });
  fireEvent.click(screen.getByRole('button', { name: 'Previous' }));
  expect(mockUsePhotos).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }));
});

it('filters on the server, back to page 1, and Select all covers every matching photo', async () => {
  global.fetch = jest.fn(async () => ({ ok: true, json: async () => ({ ids: ['p1', 'p2', 'p77'] }) })) as unknown as typeof fetch;
  render(<PhotosView />);
  fireEvent.click(screen.getByRole('button', { name: '2' }));
  fireEvent.click(screen.getByRole('button', { name: 'Orientation' }));
  expect(mockUsePhotos).toHaveBeenLastCalledWith(expect.objectContaining({ page: 0, orientation: 'landscape' }));

  fireEvent.click(screen.getByRole('button', { name: /Select$/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Select all 120' }));
  await waitFor(() => expect(screen.getByText('3 selected')).toBeTruthy());
  const url = String((global.fetch as jest.Mock).mock.calls[0][0]);
  expect(url).toContain('idsOnly=true');
  expect(url).toContain('orientation=landscape');
});

it('Select page selects this page, and again unselects it', () => {
  render(<PhotosView />);
  fireEvent.click(screen.getByRole('button', { name: /Select$/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Select page' }));
  expect(screen.getByText('2 selected')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Unselect page' }));
  expect(screen.getByText('0 selected')).toBeTruthy();
});

it('lists the first, last and nearby page numbers', () => {
  expect(pageNumbers(0, 3)).toEqual([0, 1, 2]);
  expect(pageNumbers(5, 12)).toEqual([0, null, 3, 4, 5, 6, 7, null, 11]);
});
