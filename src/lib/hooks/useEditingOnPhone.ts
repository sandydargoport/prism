'use client';

import { useSyncExternalStore } from 'react';
import { remoteEditHost } from '@/lib/displays/remoteEdit';
import { MOBILE_BREAKPOINT } from './useIsMobile';

function subscribe(changed: () => void): () => void {
  if (!remoteEditHost()) return () => {};
  const page = window.parent;
  page.addEventListener('resize', changed);
  return () => page.removeEventListener('resize', changed);
}

/** See useEditingOnPhone; for code outside a component. */
export function editingOnPhone(): boolean {
  return !!remoteEditHost() && window.parent.innerWidth < MOBILE_BREAKPOINT;
}

/**
 * In the canvas's frame: whether the editor page around it is phone sized
 * (#1536). The frame itself is as large as the screen it draws, so its own
 * width does not say. There the picture is only a preview, and widgets are
 * arranged with buttons in the list.
 */
export function useEditingOnPhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    editingOnPhone,
    () => false,
  );
}
