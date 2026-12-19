'use client';

/**
 * The household's chore categories (#841), shared by every reader.
 *
 * Every chore row, the filter menu and the chore form read the same list, so
 * it lives in one module-level store: the first reader fetches it, the rest
 * share the answer, and a change made in Manage categories reaches them all.
 * Until the list arrives the built-ins stand in, so a row never shows a gap.
 */

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import {
  BUILT_IN_CHORE_CATEGORIES,
  choreCategoryEmoji,
  choreCategoryLabel,
  type ChoreCategory,
} from '@/lib/chores/choreCategories';
import { sharedGet } from '@/lib/utils/sharedGet';

let current: readonly ChoreCategory[] = BUILT_IN_CHORE_CATEGORIES;
let loaded = false;
const listeners = new Set<() => void>();

function setCategories(next: readonly ChoreCategory[]) {
  current = next;
  listeners.forEach((l) => l());
}

export async function reloadChoreCategories(): Promise<void> {
  try {
    const res = await sharedGet('/api/chores/categories');
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.categories)) {
      loaded = true;
      setCategories(data.categories);
    }
  } catch {
    // Keep what we have.
  }
}

/** Tests only: forget the shared list. */
export function resetChoreCategoriesForTest(): void {
  current = BUILT_IN_CHORE_CATEGORIES;
  loaded = false;
  listeners.clear();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

async function send(url: string, method: string, body?: unknown): Promise<void> {
  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Could not save the category');
  }
  await reloadChoreCategories();
}

export function useChoreCategories() {
  const categories = useSyncExternalStore(subscribe, () => current, () => BUILT_IN_CHORE_CATEGORIES);

  useEffect(() => {
    if (!loaded) void reloadChoreCategories();
  }, []);

  const emojiFor = useCallback((key: string) => choreCategoryEmoji(key, categories), [categories]);
  const labelFor = useCallback((key: string) => choreCategoryLabel(key, categories), [categories]);

  const addCategory = useCallback(
    (label: string, emoji: string) => send('/api/chores/categories', 'POST', { label, emoji }), []);
  const updateCategory = useCallback(
    (key: string, changes: { label?: string; emoji?: string }) =>
      send(`/api/chores/categories/${encodeURIComponent(key)}`, 'PATCH', changes), []);
  const deleteCategory = useCallback(
    (key: string) => send(`/api/chores/categories/${encodeURIComponent(key)}`, 'DELETE'), []);

  return { categories, emojiFor, labelFor, addCategory, updateCategory, deleteCategory, refresh: reloadChoreCategories };
}
