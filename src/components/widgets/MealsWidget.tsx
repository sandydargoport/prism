'use client';

import * as React from 'react';
import { Emoji } from '@/components/ui/Emoji';
import { DAYS_OF_WEEK_MON_FIRST, DAYS_OF_WEEK, type DayOfWeek } from '@/lib/constants/days';
import { useState, useMemo, useCallback } from 'react';
import { format, startOfWeek, addDays, parseISO, differenceInCalendarDays } from 'date-fns';
import { UtensilsCrossed, Plus, ChevronLeft, ChevronRight, Clock, CheckCircle2, Undo2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useWeekStartsOn } from '@/lib/hooks/useWeekStartsOn';
import { useLocalDateKey } from '@/lib/hooks/useLocalDateKey';
import { WidgetContainer, WidgetEmpty } from './WidgetContainer';
import { Button, Badge, UserAvatar } from '@/components/ui';
import { Input } from '@/components/ui/input';
import { useNow } from '@/lib/hooks/useNow';
import { useStartAtNext } from '@/lib/hooks/useStartAtNext';
import { startAnchor, type StartEntry } from '@/lib/utils/startAtNext';
import { isMealOver } from '@/components/calendar/cells/itemTime';

// Meal type imported from shared types
import type { Meal } from '@/types';
export type { Meal };

export interface MealsWidgetProps {
  meals?: Meal[];
  weekOf?: string;
  loading?: boolean;
  error?: string | null;
  onMarkCooked?: (mealId: string) => void;
  onUnmarkCooked?: (mealId: string) => void;
  onAddMeal?: (meal: Record<string, unknown>) => void;
  onAddClick?: () => void;
  onWeekChange?: (weekOf: string) => void;
  /** Callback when a meal row is clicked (opens edit modal). */
  onMealClick?: (meal: Meal) => void;
  titleHref?: string;
  className?: string;
}

export const MealsWidget = React.memo(function MealsWidget({
  meals: externalMeals,
  weekOf,
  loading = false,
  error = null,
  onMarkCooked,
  onUnmarkCooked,
  onAddMeal,
  onAddClick,
  onWeekChange,
  onMealClick,
  titleHref,
  className,
}: MealsWidgetProps) {
  const { weekStartsOn } = useWeekStartsOn();
  const todayKey = useLocalDateKey();
  const today = parseISO(todayKey);
  const defaultWeekStart = startOfWeek(today, { weekStartsOn });
  // Weeks away from the current one, not an absolute week: a wall display is
  // never reloaded, and an absolute week captured at mount would keep showing
  // it after midnight moves "today" into the next week.
  const [weekOffset, setWeekOffset] = useState(() =>
    weekOf ? Math.round(differenceInCalendarDays(parseISO(weekOf), defaultWeekStart) / 7) : 0
  );
  const currentWeek = addDays(defaultWeekStart, weekOffset * 7);
  const [showAddModal, setShowAddModal] = useState(false);

  const allMeals = externalMeals || [];
  const weekOfString = format(currentWeek, 'yyyy-MM-dd');
  const weekEndString = format(addDays(currentWeek, 6), 'yyyy-MM-dd');
  const isCurrentWeek = weekOffset === 0;

  const { weekMeals, mealsByDay } = useMemo(() => {
    // Filter by the meal's absolute date within the visible 7-day window. This
    // is stable across "week starts on" changes (unlike matching weekOf, whose
    // boundary moves with the preference and would hide the whole plan). Falls
    // back to weekOf for any legacy row that predates the date backfill.
    const weekMeals = allMeals.filter((meal) =>
      meal.date ? meal.date >= weekOfString && meal.date <= weekEndString : meal.weekOf === weekOfString
    );
    return { weekMeals, mealsByDay: groupMealsByDay(weekMeals) };
  }, [allMeals, weekOfString, weekEndString]);

  // The list opens at the next meal not yet eaten, the ones that are over
  // greyed above it (#1370). Only this week: another week opens at its top.
  // useNow re-renders the widget as meal times pass, so the list follows.
  const now = useNow(30_000);
  const days = useMemo(() => Array.from({ length: 7 }, (_, index) => {
    // Derive the day NAME from the actual column date rather than a fixed
    // Monday-first list, or the labels desync from the dates whenever the
    // week does not start on Monday. getDay() is 0=Sun, matching
    // DAYS_OF_WEEK's Sunday-first indexing.
    const date = addDays(parseISO(weekOfString), index);
    const dateKey = format(date, 'yyyy-MM-dd');
    const day = DAYS_OF_WEEK[date.getDay()]!; // getDay() is 0–6
    const meals = (mealsByDay[day] || []).map((meal) => ({ meal, over: isMealOver(dateKey, meal, now) }));
    return { date, dateKey, day, meals };
  }), [weekOfString, mealsByDay, now]);
  const anchor = useMemo(() => {
    if (!isCurrentWeek) return null;
    const entries: StartEntry[] = days.flatMap(({ dateKey, meals }) =>
      meals.map(({ meal, over }) => ({ key: `meal-${meal.id}`, group: `day-${dateKey}`, over })));
    return startAnchor(entries);
  }, [days, isCurrentWeek]);
  const listRef = useStartAtNext(anchor);

  const goToPreviousWeek = useCallback(() => {
    setWeekOffset((o) => o - 1);
    onWeekChange?.(format(addDays(currentWeek, -7), 'yyyy-MM-dd'));
  }, [currentWeek, onWeekChange]);

  const goToNextWeek = useCallback(() => {
    setWeekOffset((o) => o + 1);
    onWeekChange?.(format(addDays(currentWeek, 7), 'yyyy-MM-dd'));
  }, [currentWeek, onWeekChange]);

  const goToThisWeek = useCallback(() => {
    setWeekOffset(0);
    onWeekChange?.(format(defaultWeekStart, 'yyyy-MM-dd'));
  }, [defaultWeekStart, onWeekChange]);

  const handleAddClick = useCallback(() => {
    if (onAddMeal) {
      setShowAddModal(true);
    } else if (onAddClick) {
      onAddClick();
    }
  }, [onAddMeal, onAddClick, setShowAddModal]);

  return (
    <>
      <WidgetContainer
        title="Meals"
        titleHref={titleHref}
        icon={<UtensilsCrossed className="h-4 w-4" />}
        size="large"
        loading={loading}
        error={error}
        actions={
          <div className="flex items-center gap-2">
            {/* The dates go first on a narrow widget, so the title keeps its whole word (#1667). */}
            <span className="hidden text-xs font-normal text-muted-foreground @xl:inline">
              {format(currentWeek, 'MMM d')} - {format(addDays(currentWeek, 6), 'MMM d')}
            </span>
            <Button size="icon" variant="ghost" onClick={(e) => { e.stopPropagation(); goToPreviousWeek(); }} className="h-8 w-8" aria-label="Previous week">
              <ChevronLeft className="h-4 w-4" />
            </Button>
            {!isCurrentWeek && (
              <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); goToThisWeek(); }} className="h-8 px-2 text-xs">
                Today
              </Button>
            )}
            <Button size="icon" variant="ghost" onClick={(e) => { e.stopPropagation(); goToNextWeek(); }} className="h-8 w-8" aria-label="Next week">
              <ChevronRight className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" onClick={(e) => { e.stopPropagation(); handleAddClick(); }} className="h-8 w-8" aria-label="Add meal">
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        }
        className={cn('@container', className)}
      >
        {weekMeals.length === 0 ? (
          <WidgetEmpty
            icon={<UtensilsCrossed className="h-8 w-8" />}
            message="No meals planned this week"
            action={
              <Button size="sm" variant="outline" onClick={handleAddClick}>
                Add Meal
              </Button>
            }
          />
        ) : (
          <div ref={listRef} data-meals-list className="overflow-auto h-full -mr-2 pr-2">
            <div className="space-y-3">
              {days.map(({ date, dateKey, day, meals }) => (
                <DaySection
                  key={dateKey}
                  day={day}
                  date={date}
                  dateKey={dateKey}
                  meals={meals}
                  isToday={dateKey === todayKey}
                  onMarkCooked={onMarkCooked}
                  onUnmarkCooked={onUnmarkCooked}
                  onMealClick={onMealClick}
                />
              ))}
            </div>
          </div>
        )}
      </WidgetContainer>

      {showAddModal && (
        <WidgetAddMealModal
          weekOf={weekOfString}
          onClose={() => setShowAddModal(false)}
          onSave={(meal) => {
            onAddMeal?.(meal);
            setShowAddModal(false);
          }}
        />
      )}
    </>
  );
});

function DaySection({
  day, date, dateKey, meals, isToday, onMarkCooked, onUnmarkCooked, onMealClick,
}: {
  day: Meal['dayOfWeek'];
  date: Date;
  dateKey: string;
  meals: Array<{ meal: Meal; over: boolean }>;
  isToday: boolean;
  onMarkCooked?: (mealId: string) => void;
  onUnmarkCooked?: (mealId: string) => void;
  onMealClick?: (meal: Meal) => void;
}) {
  if (meals.length === 0) return null;
  return (
    <div data-scroll-anchor={`day-${dateKey}`} className={cn('space-y-1', isToday && 'rounded-lg bg-accent/30 p-2 -m-2')}>
      <div className="flex items-center gap-2">
        <h4 className={cn('text-sm font-semibold capitalize', isToday && 'text-primary')}>{day}</h4>
        <span className="text-xs text-muted-foreground">{format(date, 'MMM d')}</span>
        {isToday && <Badge variant="default" className="text-3xs px-1.5 py-0">Today</Badge>}
      </div>
      <div className="space-y-1">
        {meals.map(({ meal, over }) => (
          <MealItem
            key={meal.id}
            meal={meal}
            over={over}
            onMarkCooked={onMarkCooked}
            onUnmarkCooked={onUnmarkCooked}
            onClick={onMealClick ? () => onMealClick(meal) : undefined}
          />
        ))}
      </div>
    </div>
  );
}

function MealItem({
  meal, over, onMarkCooked, onUnmarkCooked, onClick,
}: {
  meal: Meal;
  /** The meal's time has passed (see isMealOver): greyed, not struck through. */
  over: boolean;
  onMarkCooked?: (mealId: string) => void;
  onUnmarkCooked?: (mealId: string) => void;
  onClick?: () => void;
}) {
  const isCooked = !!meal.cookedAt;
  return (
    <div
      data-scroll-anchor={`meal-${meal.id}`}
      data-meal-over={over || undefined}
      className={cn('flex items-start gap-2 p-2 rounded-md', 'hover:bg-accent/50 transition-colors group', (isCooked || over) && 'opacity-60')}
    >
      <span className="text-base shrink-0"><Emoji e={getMealTypeEmoji(meal.mealType)} /></span>
      {/* Meal content — clickable surface that opens the edit modal. */}
      <div
        className={cn('flex-1 min-w-0', onClick && 'cursor-pointer')}
        role={onClick ? 'button' : undefined}
        tabIndex={onClick ? 0 : undefined}
        onClick={onClick}
        onKeyDown={onClick ? (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } } : undefined}
      >
        <div className="flex items-center gap-2">
          <span className={cn('text-sm font-medium truncate', isCooked && 'line-through text-muted-foreground')}>{meal.name}</span>
          <Badge variant="outline" className="text-3xs px-1.5 py-0 capitalize">{meal.mealType}</Badge>
          {(meal.prepTime || meal.cookTime) && (
            <div className="flex items-center gap-0.5 text-xs text-muted-foreground">
              <Clock className="h-3 w-3" />
              <span>{(meal.prepTime || 0) + (meal.cookTime || 0)}m</span>
            </div>
          )}
        </div>
        {isCooked && meal.cookedBy && (
          <div className="flex items-center gap-1 mt-0.5">
            <CheckCircle2 className="h-3 w-3 text-muted-foreground" />
            <UserAvatar name={meal.cookedBy.name} color={meal.cookedBy.color} size="sm" className="h-6 w-6 text-4xs" />
            <span className="text-xs text-muted-foreground">{meal.cookedBy.name} cooked this</span>
          </div>
        )}
      </div>
      {/* Cooked toggle — stops propagation so the row click doesn't fire too. */}
      {isCooked && onUnmarkCooked ? (
        <Button size="icon" variant="ghost" onClick={(e) => { e.stopPropagation(); onUnmarkCooked(meal.id); }}
          className="h-7 w-7 shrink-0 opacity-0 group-hover:opacity-100 pointer-coarse:opacity-60 transition-opacity" title="Undo" aria-label="Undo mark as cooked">
          <Undo2 className="h-4 w-4" />
        </Button>
      ) : !isCooked && onMarkCooked ? (
        <Button size="icon" variant="ghost" onClick={(e) => { e.stopPropagation(); onMarkCooked(meal.id); }} className="h-7 w-7 shrink-0" aria-label="Mark as cooked">
          <CheckCircle2 className="h-4 w-4" />
        </Button>
      ) : null}
    </div>
  );
}

function WidgetAddMealModal({
  weekOf, onClose, onSave,
}: {
  weekOf: string;
  onClose: () => void;
  onSave: (meal: Record<string, unknown>) => void;
}) {
  const [name, setName] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState<Meal['dayOfWeek']>('monday');
  const [mealType, setMealType] = useState<Meal['mealType']>('dinner');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({ name: name.trim(), weekOf, dayOfWeek, mealType });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50" onClick={onClose}>
      <div className="bg-card rounded-lg p-5 max-w-sm w-full mx-4 shadow-lg border border-border" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold">Add Meal</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></Button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-3">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Meal name..." autoFocus />
          <div>
            <label className="text-xs font-medium text-muted-foreground">Day</label>
            <div className="grid grid-cols-4 gap-1.5 mt-1">
              {DAYS_OF_WEEK_MON_FIRST.map((day) => (
                <Button key={day} type="button" variant={dayOfWeek === day ? 'default' : 'outline'}
                  size="sm" onClick={() => setDayOfWeek(day)} className="capitalize text-xs px-1">
                  {day.slice(0, 3)}
                </Button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Type</label>
            <div className="flex gap-1.5 mt-1">
              {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map((type) => (
                <Button key={type} type="button" variant={mealType === type ? 'default' : 'outline'}
                  size="sm" onClick={() => setMealType(type)} className="capitalize text-xs">
                  {getMealTypeEmoji(type)} {type}
                </Button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>Cancel</Button>
            <Button type="submit" size="sm" disabled={!name.trim()}>Add</Button>
          </div>
        </form>
      </div>
    </div>
  );
}

function groupMealsByDay(meals: Meal[]): Record<Meal['dayOfWeek'], Meal[]> {
  const grouped: Record<Meal['dayOfWeek'], Meal[]> = {
    ...DAYS_OF_WEEK.reduce((acc, d) => { acc[d] = []; return acc; }, {} as Record<DayOfWeek, Meal[]>),
  };
  meals.forEach((meal) => { grouped[meal.dayOfWeek].push(meal); });
  const mealTypeOrder = { breakfast: 0, lunch: 1, dinner: 2, snack: 3 };
  Object.keys(grouped).forEach((day) => {
    grouped[day as Meal['dayOfWeek']].sort((a, b) => mealTypeOrder[a.mealType] - mealTypeOrder[b.mealType]);
  });
  return grouped;
}

function getMealTypeEmoji(mealType: string): string {
  switch (mealType) {
    case 'breakfast': return '🌅';
    case 'lunch': return '🌮';
    case 'dinner': return '🍽️';
    case 'snack': return '🍿';
    default: return '🍴';
  }
}
