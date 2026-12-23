/**
 * @jest-environment jsdom
 */

/**
 * Selecting many photos at once (#1613): Shift-click selects the range from
 * the last photo picked, and dragging across photos selects each one passed.
 */
import * as React from 'react';
import { fireEvent, render } from '@testing-library/react';
import { PhotoGallery } from '../PhotoGallery';
import type { Photo } from '@/lib/hooks/usePhotos';

// jsdom has no PointerEvent; a MouseEvent carries the button and Shift key.
if (!('PointerEvent' in globalThis)) {
  Object.assign(globalThis, { PointerEvent: class extends MouseEvent {} });
}

const photos = ['a', 'b', 'c', 'd', 'e'].map((id) => ({
  id, usage: 'gallery', width: 2000, height: 1500, originalFilename: `${id}.jpg`,
})) as unknown as Photo[];

function setup(selected: string[] = []) {
  const onSetSelected = jest.fn();
  const { container } = render(
    <PhotoGallery photos={photos} loading={false} onPhotoClick={jest.fn()} selectMode
      selectedIds={new Set(selected)} onSetSelected={onSetSelected} />,
  );
  const tiles = Array.from(container.querySelectorAll('[data-photo-tile]'));
  return { onSetSelected, tiles };
}

it('Shift-click selects every photo from the last one picked', () => {
  const { onSetSelected, tiles } = setup();
  fireEvent.pointerDown(tiles[1]!, { button: 0 });
  fireEvent.pointerUp(window);
  fireEvent.pointerDown(tiles[3]!, { button: 0, shiftKey: true });
  expect(onSetSelected).toHaveBeenLastCalledWith(['b', 'c', 'd'], true);
});

it('dragging across photos selects each one it passes', () => {
  const { onSetSelected, tiles } = setup();
  fireEvent.pointerDown(tiles[0]!, { button: 0 });
  fireEvent.pointerEnter(tiles[1]!);
  fireEvent.pointerEnter(tiles[2]!);
  fireEvent.pointerUp(window);
  fireEvent.pointerEnter(tiles[3]!); // after letting go: nothing
  expect(onSetSelected.mock.calls).toEqual([[['a'], true], [['b'], true], [['c'], true]]);
});

it('a drag that starts on a selected photo unselects', () => {
  const { onSetSelected, tiles } = setup(['a', 'b']);
  fireEvent.pointerDown(tiles[0]!, { button: 0 });
  fireEvent.pointerEnter(tiles[1]!);
  expect(onSetSelected.mock.calls).toEqual([[['a'], false], [['b'], false]]);
});
