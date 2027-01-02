'use client';

import { useCallback, useEffect } from 'react';
import { readStored, useStoredString, writeStored } from './useStoredValue';
import { toast } from '@/components/ui/use-toast';
import { TAP_COMPLETES_TASK_SETTING } from '@/lib/tasks/tapCompletes';
import { sharedGet } from '@/lib/utils/sharedGet';

// The browser's copy, so the first paint already has the household's choice.
const CACHE_KEY = 'prism:tap-completes-task';

// One settings fetch per page load, however many task lists are mounted.
let synced: Promise<void> | null = null;

function syncFromDatabase(): Promise<void> {
  synced ??= sharedGet('/api/settings')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data?.settings) writeStored(CACHE_KEY, data.settings[TAP_COMPLETES_TASK_SETTING] === false ? 'false' : null);
    })
    .catch(() => {});
  return synced;
}

/** Test seam: forget that this page load already synced. */
export function resetTapCompletesTaskSync(): void {
  synced = null;
}

/**
 * Whether a tap anywhere on a task completes it (#1705). Off, a task has a
 * checkbox to complete it and a tap on the rest of it opens it, so a touch
 * meant to scroll cannot complete one.
 */
export function useTapCompletesTask(): { tapCompletes: boolean; setTapCompletes: (on: boolean) => void } {
  const tapCompletes = useStoredString(CACHE_KEY) !== 'false';

  useEffect(() => {
    void syncFromDatabase();
  }, []);

  const setTapCompletes = useCallback((on: boolean) => {
    const before = readStored(CACHE_KEY);
    writeStored(CACHE_KEY, on ? null : 'false');
    // A refused or failed save puts the switch back and says so (#1229).
    const putBack = (refused: boolean) => {
      writeStored(CACHE_KEY, before);
      toast({
        title: 'Not saved',
        description: refused ? 'Only a parent can change this.' : 'Check the connection and try again.',
        variant: 'destructive',
      });
    };
    fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: TAP_COMPLETES_TASK_SETTING, value: on }),
    }).then((res) => { if (!res.ok) putBack(res.status === 401 || res.status === 403); }, () => putBack(false));
  }, []);

  return { tapCompletes, setTapCompletes };
}
