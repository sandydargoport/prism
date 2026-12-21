'use client';

import { useState, useCallback } from 'react';
import { useVisibilityPolling } from './useVisibilityPolling';
import { usePollingInterval } from './usePollingInterval';
import { useCachedMountFetch } from './useCachedMountFetch';
import { navCacheGet, navCacheSet } from '@/lib/utils/navCache';

export interface Goal {
  id: string;
  name: string;
  description?: string;
  pointCost: number;
  emoji?: string;
  priority: number;
  recurring: boolean;
  recurrencePeriod?: 'weekly' | 'monthly' | 'yearly' | null;
  active: boolean;
  lastResetAt: string;
  createdAt: string;
  fullyAchieved: boolean;
  /** The children whose points fill it (#1288); null means every child. */
  childIds?: string[] | null;
}

export interface ChildProgress {
  allocated: number;
  achieved: boolean;
}

export interface GoalChild {
  userId: string;
  name: string;
  color: string;
  counters: { weekly: number; monthly: number; yearly: number };
}

interface GoalsResponse {
  goals: Goal[];
  progress: Record<string, Record<string, ChildProgress>>;
  /** Times each child reached each goal, by child then goal (#1612). */
  history?: Record<string, Record<string, number>>;
  children: GoalChild[];
}

interface UseGoalsResult {
  goals: Goal[];
  progress: Record<string, Record<string, ChildProgress>>;
  history: Record<string, Record<string, number>>;
  goalChildren: GoalChild[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createGoal: (data: {
    name: string;
    description?: string;
    pointCost: number;
    emoji?: string;
    recurring?: boolean;
    recurrencePeriod?: 'weekly' | 'monthly' | 'yearly';
    childIds?: string[] | null;
  }) => Promise<void>;
  updateGoal: (id: string, data: Partial<{
    name: string;
    description?: string;
    pointCost: number;
    emoji?: string;
    recurring: boolean;
    recurrencePeriod: 'weekly' | 'monthly' | 'yearly';
    active: boolean;
    childIds: string[] | null;
  }>) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
  reorderGoals: (goalIds: string[]) => Promise<void>;
  redeemGoal: (goalId: string, userId: string) => Promise<void>;
}

export function useGoals(options: { refreshInterval?: number; enabled?: boolean } = {}): UseGoalsResult {
  const { refreshInterval = 2 * 60 * 1000, enabled = true } = options;
  // One refresh interval's worth of age is what this hook already tolerates,
  // so a cached value that young is current by its own standard.
  const maxAgeMs = usePollingInterval(refreshInterval);
  const cached = navCacheGet<GoalsResponse>('/api/goals', maxAgeMs);
  const [goals, setGoals] = useState<Goal[]>(() => cached?.goals ?? []);
  const [progress, setProgress] = useState<Record<string, Record<string, ChildProgress>>>(() => cached?.progress ?? {});
  const [history, setHistory] = useState<Record<string, Record<string, number>>>(() => cached?.history ?? {});
  const [goalChildren, setGoalChildren] = useState<GoalChild[]>(() => cached?.children ?? []);
  const [loading, setLoading] = useState(!cached);
  const [error, setError] = useState<string | null>(null);

  const fetchGoals = useCallback(async () => {
    if (!navCacheGet('/api/goals', maxAgeMs)) setLoading(true);
    try {
      setError(null);
      const response = await fetch('/api/goals');
      if (!response.ok) throw new Error('Failed to fetch goals');

      const data: GoalsResponse = await response.json();
      navCacheSet('/api/goals', data);
      setGoals(data.goals);
      setProgress(data.progress);
      setHistory(data.history ?? {});
      setGoalChildren(data.children);
    } catch (err) {
      console.error('Error fetching goals:', err);
      setError(err instanceof Error ? err.message : 'Failed to fetch goals');
    } finally {
      setLoading(false);
    }
  }, [maxAgeMs]);

  const createGoal = useCallback(async (data: {
    name: string;
    description?: string;
    pointCost: number;
    emoji?: string;
    recurring?: boolean;
    recurrencePeriod?: 'weekly' | 'monthly' | 'yearly';
    childIds?: string[] | null;
  }) => {
    const response = await fetch('/api/goals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || 'Failed to create goal');
    }
    await fetchGoals();
  }, [fetchGoals]);

  const updateGoal = useCallback(async (id: string, data: Record<string, unknown>) => {
    const response = await fetch(`/api/goals/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || 'Failed to update goal');
    }
    await fetchGoals();
  }, [fetchGoals]);

  const deleteGoal = useCallback(async (id: string) => {
    const response = await fetch(`/api/goals/${id}`, { method: 'DELETE' });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || 'Failed to delete goal');
    }
    await fetchGoals();
  }, [fetchGoals]);

  const reorderGoals = useCallback(async (goalIds: string[]) => {
    const response = await fetch('/api/goals/reorder', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order: goalIds }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || 'Failed to reorder goals');
    }
    await fetchGoals();
  }, [fetchGoals]);

  const redeemGoal = useCallback(async (goalId: string, userId: string) => {
    const response = await fetch(`/api/goals/${goalId}/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userId }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || 'Failed to redeem goal');
    }
    await fetchGoals();
  }, [fetchGoals]);

  const adoptGoals = useCallback((data: GoalsResponse) => {
    setGoals(data.goals);
    setProgress(data.progress);
      setHistory(data.history ?? {});
    setGoalChildren(data.children);
    setLoading(false);
  }, []);

  useCachedMountFetch<GoalsResponse>({
    key: '/api/goals',
    enabled,
    maxAgeMs,
    fetch: fetchGoals,
    adopt: adoptGoals,
  });

  useVisibilityPolling(fetchGoals, enabled ? refreshInterval : 0);

  return {
    goals, progress, history, goalChildren, loading, error,
    refresh: fetchGoals, createGoal, updateGoal, deleteGoal, reorderGoals, redeemGoal,
  };
}
