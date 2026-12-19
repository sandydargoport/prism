'use client';

import { useState, useCallback } from 'react';
import { useFetchOnMount } from '@/lib/hooks/useFetchOnMount';
import { format, startOfWeek, addDays, parseISO } from 'date-fns';
import { toast } from '@/components/ui/use-toast';
import { useConfirmDialog } from '@/lib/hooks/useConfirmDialog';
import { useAuth } from '@/components/providers/AuthProvider';
import { useTimeFormat } from '@/components/providers';
import { useLocalDateKey } from '@/lib/hooks/useLocalDateKey';
import { useWeekStartsOn } from '@/lib/hooks/useWeekStartsOn';
import type { Meal } from '@/types';

// Snack between lunch and dinner — matches the order used by CalendarView's
// `sortMealsByType` so a day's meal stack reads the same in both UIs.
const mealTypeOrder: Record<string, number> = { breakfast: 0, lunch: 1, snack: 2, dinner: 3 };

export function useMealsViewData() {
  const { weekStartsOn } = useWeekStartsOn();
  // Today in the display zone, as a local-midnight Date for date-fns. The
  // days on the page are dates, not instants, so the device zone has no say.
  const { displayTimezone } = useTimeFormat();
  const today = parseISO(useLocalDateKey(displayTimezone));
  const defaultWeekStart = startOfWeek(today, { weekStartsOn });
  const { requireAuth } = useAuth();
  const { confirm, choose, dialogProps: confirmDialogProps } = useConfirmDialog();

  const [currentWeek, setCurrentWeek] = useState<Date>(defaultWeekStart);
  const weekOfString = format(currentWeek, 'yyyy-MM-dd');
  const weekEndString = format(addDays(currentWeek, 6), 'yyyy-MM-dd');
  const [meals, setMeals] = useState<Meal[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedDay, setSelectedDay] = useState<Meal['dayOfWeek'] | null>(null);
  const [editingMeal, setEditingMeal] = useState<Meal | null>(null);

  const fetchMeals = useCallback(async () => {
    try {
      // Fetch by absolute date range so the plan is stable across "week starts
      // on" changes (weekOf's boundary moves with the preference).
      const res = await fetch(`/api/meals?from=${weekOfString}&to=${weekEndString}`);
      if (res.ok) {
        const data = await res.json();
        setMeals(data.meals || []);
      }
    } catch (err) {
      console.error('Failed to fetch meals:', err);
    } finally {
      setLoading(false);
    }
  }, [weekOfString, weekEndString]);

  // Show the loading state only when the week changes, not on the refetch
  // that follows each edit.
  const loadWeek = useCallback(async () => {
    setLoading(true);
    await fetchMeals();
  }, [fetchMeals]);
  useFetchOnMount(loadWeek);

  const goToPreviousWeek = useCallback(() => setCurrentWeek(prev => addDays(prev, -7)), []);
  const goToNextWeek = useCallback(() => setCurrentWeek(prev => addDays(prev, 7)), []);
  const goToThisWeek = useCallback(() => setCurrentWeek(defaultWeekStart), [defaultWeekStart]);
  const isCurrentWeek = format(currentWeek, 'yyyy-MM-dd') === format(defaultWeekStart, 'yyyy-MM-dd');

  const mealsByDay = meals.reduce<Record<string, Meal[]>>((acc, meal) => {
    if (!acc[meal.dayOfWeek]) acc[meal.dayOfWeek] = [];
    acc[meal.dayOfWeek]!.push(meal);
    return acc;
  }, {});
  Object.values(mealsByDay).forEach((dayMeals) => {
    dayMeals.sort((a, b) => (mealTypeOrder[a.mealType] ?? 9) - (mealTypeOrder[b.mealType] ?? 9));
  });

  const markCooked = async (mealId: string) => {
    const user = await requireAuth("Who cooked this?");
    if (!user) return;
    try {
      await fetch(`/api/meals/${mealId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cookedBy: user.id }),
      });
      await fetchMeals();
    } catch (err) {
      console.error('Failed to mark cooked:', err);
    }
  };

  const unmarkCooked = async (mealId: string) => {
    try {
      await fetch(`/api/meals/${mealId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cookedBy: null }),
      });
      await fetchMeals();
    } catch (err) {
      console.error('Failed to unmark cooked:', err);
    }
  };

  const deleteMeal = async (mealId: string) => {
    // A repeating meal (#1572) can go alone, or with every later one, which
    // ends the repeat.
    const repeating = meals.find((m) => m.id === mealId)?.seriesId;
    let scope = '';
    if (repeating) {
      const pick = await choose('Delete this repeating meal?', 'Delete only this one, or this one and every later one, which stops the repeat.', { confirmLabel: 'This meal', altLabel: 'This and later ones' });
      if (!pick) return;
      if (pick === 'alt') scope = '?scope=later';
    } else if (!await confirm('Delete this meal?', 'This will remove the meal from the planner.')) return;
    try {
      await fetch(`/api/meals/${mealId}${scope}`, { method: 'DELETE' });
      await fetchMeals();
    } catch (err) {
      console.error('Failed to delete meal:', err);
    }
  };

  const addMeal = async (meal: Record<string, unknown>) => {
    const user = await requireAuth("Who's planning this meal?");
    if (!user) return;
    // One meal on several days (#1496) is one meal per day, asked for once.
    const { daysOfWeek, ...one } = meal;
    const days = Array.isArray(daysOfWeek) && daysOfWeek.length > 0 ? daysOfWeek : [one.dayOfWeek];
    try {
      for (const dayOfWeek of days) {
        const response = await fetch('/api/meals', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...one, dayOfWeek, createdBy: user.id }),
        });
        if (!response.ok) {
          const data = await response.json().catch(() => ({}));
          throw new Error(data.error || 'Failed to create meal');
        }
      }
      await fetchMeals();
    } catch (err) {
      console.error('Failed to add meal:', err);
      toast({ title: err instanceof Error ? err.message : 'Failed to add meal', variant: 'destructive' });
    }
  };

  const editMeal = async (mealId: string, updates: Partial<Meal>) => {
    try {
      await fetch(`/api/meals/${mealId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      await fetchMeals();
    } catch (err) {
      console.error('Failed to edit meal:', err);
    }
  };

  const handleDropMeal = async (mealId: string, newDay: Meal['dayOfWeek']) => {
    try {
      await fetch(`/api/meals/${mealId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayOfWeek: newDay, weekOf: weekOfString }),
      });
      await fetchMeals();
    } catch (err) {
      console.error('Failed to move meal:', err);
    }
  };

  const totalMeals = meals.length;
  const cookedMeals = meals.filter((m) => m.cookedAt).length;

  return {
    weekStartsOn, today, currentWeek, weekOfString, loading,
    showAddModal, setShowAddModal,
    selectedDay, setSelectedDay,
    editingMeal, setEditingMeal,
    goToPreviousWeek, goToNextWeek, goToThisWeek, isCurrentWeek,
    mealsByDay,
    markCooked, unmarkCooked, deleteMeal, addMeal, editMeal, handleDropMeal,
    refresh: fetchMeals,
    totalMeals, cookedMeals,
    confirmDialogProps,
  };
}
