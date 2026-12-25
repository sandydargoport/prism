'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Chore } from '@/types';
import { choreGroups, timesADay } from './ChoresDoList';

/**
 * The plane, when someone finishes their own last chore of the day.
 *
 * Only what is due today counts, and only theirs: nobody waits for the rest of
 * the family, or for a weekly chore that is due on another day. A chore waiting
 * for a parent is done as far as its person is concerned.
 */
export function useChoreCelebration(chores: Chore[], now: Date, timeZone?: string) {
  const [celebrating, setCelebrating] = useState<{ id: string; name: string } | null>(null);
  // The list as it is when a tick has saved, not when it was tapped.
  const latest = useRef(chores);
  // Finished here, but still in the list until it is read again.
  const finished = useRef(new Set<string>());
  useEffect(() => {
    latest.current = chores;
    finished.current.clear();
  }, [chores]);

  /** Runs a tick (true once it is saved), then celebrates if it was the last. */
  const celebrateAfter = useCallback(async (chore: Chore, save: () => Promise<boolean>): Promise<boolean> => {
    const dueToday = (list: Chore[]) => choreGroups(list, now, timeZone).today;
    const wasDue = dueToday([chore]).length > 0;
    // A chore done more than once a day (#1107) has more ticks to go.
    const finishes = (chore.doneToday ?? 0) + 1 >= timesADay(chore);
    const saved = await save();
    const person = chore.assignedTo;
    if (!saved || !person || !wasDue || !finishes) return saved;
    finished.current.add(chore.id);
    const left = dueToday(latest.current)
      .some((c) => c.assignedTo?.id === person.id && !finished.current.has(c.id));
    if (!left) setCelebrating({ id: person.id, name: person.name });
    return saved;
  }, [now, timeZone]);

  const finish = useCallback(() => setCelebrating(null), []);
  return { celebrating, celebrateAfter, finish };
}
