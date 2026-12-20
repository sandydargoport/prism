'use client';

import { MoreHorizontal } from 'lucide-react';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { usePageAdd } from '@/lib/hooks/usePageAdd';
import * as React from 'react';
import { useState } from 'react';
import Link from 'next/link';
import { Emoji } from '@/components/ui/Emoji';
import { format, addDays, isBefore } from 'date-fns';
import {
  UtensilsCrossed,
  Plus,
  ChevronLeft,
  ChevronRight,
  Trash2,
  Edit2,
  X,
  CheckCircle2,
  Undo2,
  Clock,
  ExternalLink,
  ChefHat,
  Search,
  BookOpen,
  ChevronDown,
  Soup,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { RepeatPicker, type Repeat } from '@/components/modals/RepeatPicker';
import { buildRepeatRule } from '@/lib/utils/repeatRule';
import { mealDate } from '@/lib/utils/mealDate';
import { useTimeFormat } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { UserAvatar } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { RecipeSyncModal } from '@/components/sync/RecipeSyncModal';
import { PageWrapper, SubpageHeader, FilterBar } from '@/components/layout';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { PageLoader } from '@/components/ui/spinner';
import { useMealsViewData } from './useMealsViewData';
import { useMealTouchDrag } from './useMealTouchDrag';
import { DayForecast } from './DayForecast';
import { useWeather } from '@/lib/hooks/useWeather';
import type { ForecastDay } from '@/components/widgets/WeatherWidget';
import { useRecipes, type Recipe } from '@/lib/hooks/useRecipes';
import { useAuth } from '@/components/providers';
import type { Meal } from '@/types';
import { DAYS_OF_WEEK as ALL_DAYS } from '@/lib/constants/days';
import { useSessionScopedStringSet, oneOf } from '@/lib/hooks/usePersistedState';

/** The meal types a filter may hold — mirrors Meal['mealType'] in types/models. */
const isMealType = oneOf<Meal['mealType']>('breakfast', 'lunch', 'dinner', 'snack');

function getMealTypeEmoji(mealType: string): string {
  switch (mealType) {
    case 'breakfast': return '\u{1F305}';
    case 'lunch': return '\u{1F32E}';
    case 'dinner': return '\u{1F37D}\uFE0F';
    case 'snack': return '\u{1F37F}';
    default: return '\u{1F374}';
  }
}

export function MealsView() {
  const isMobile = useIsMobile();
  const { requireAuth } = useAuth();
  const { data: weather } = useWeather();
  const {
    weekStartsOn, today, currentWeek, weekOfString, loading,
    showAddModal, setShowAddModal,
    selectedDay, setSelectedDay,
    editingMeal, setEditingMeal,
    goToPreviousWeek, goToNextWeek, goToThisWeek, isCurrentWeek,
    mealsByDay,
    markCooked, unmarkCooked, deleteMeal, addMeal, editMeal, handleDropMeal,
    refresh,
    totalMeals, cookedMeals,
    confirmDialogProps,
  } = useMealsViewData();

  const { recipes } = useRecipes({ limit: 100 });
  // Narrowing choice, and a Set — stored as an array because a Set does not
  // survive JSON, and element-validated so a meal type that no longer exists
  // cannot come back as an unselectable filter.
  const [filterMealTypes, setFilterMealTypes] = useSessionScopedStringSet<Meal['mealType']>(
    'prism-meals-filter-types', [], isMealType,
  );
  const [showSyncModal, setShowSyncModal] = useState(false);
  const orderedDays = ALL_DAYS.map(
    (_, i) => ALL_DAYS[(weekStartsOn + i) % ALL_DAYS.length]
  ) as readonly Meal['dayOfWeek'][];

  const handleAddWithAuth = async (day?: Meal['dayOfWeek']) => {
    const user = await requireAuth('Add Meal', 'Please log in to add a meal');
    if (!user) return;
    if (day) setSelectedDay(day);
    setShowAddModal(true);
  };
  usePageAdd('Add meal', () => { void handleAddWithAuth(); });

  const handleSyncWithAuth = async () => {
    const user = await requireAuth('Sync meal plan', 'Please log in to sync meals');
    if (!user) return;
    setShowSyncModal(true);
  };

  return (
    <PageWrapper>
      <div className="h-page flex flex-col">
        <SubpageHeader
          icon={<UtensilsCrossed className="h-5 w-5 text-primary" />}
          title="Meal Planner"
          badge={<Badge variant="secondary">{cookedMeals}/{totalMeals}</Badge>}
          actions={
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                {/* On a phone the round button adds a meal (#1028); this keeps the rest. */}
                {isMobile
                  ? <Button size="icon" variant="ghost" aria-label="More ways to add"><MoreHorizontal className="h-5 w-5" /></Button>
                  : <Button size="sm"><Plus className="h-4 w-4 mr-1" />Add<ChevronDown className="h-3 w-3 ml-1 opacity-70" /></Button>}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={() => handleAddWithAuth()}>
                  <Plus className="h-4 w-4 mr-2 text-muted-foreground" />
                  Add meal
                </DropdownMenuItem>
                <DropdownMenuItem onClick={handleSyncWithAuth}>
                  <Soup className="h-4 w-4 mr-2 text-muted-foreground" />
                  Sync meal plan (Tandoor / Mealie)…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          }
        />

        <FilterBar>
          <Button variant="ghost" size="icon" onClick={goToPreviousWeek} aria-label="Previous week" className="shrink-0 h-8 w-8">
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <div className="text-center shrink-0">
            <span className="text-sm font-semibold">
              {format(currentWeek, 'MMM d')} - {format(addDays(currentWeek, 6), 'MMM d, yyyy')}
            </span>
            {!isCurrentWeek && (
              <Button variant="link" size="sm" onClick={goToThisWeek} className="h-auto p-0 text-xs ml-2">This week</Button>
            )}
          </div>
          <Button variant="ghost" size="icon" onClick={goToNextWeek} aria-label="Next week" className="shrink-0 h-8 w-8">
            <ChevronRight className="h-5 w-5" />
          </Button>
          <div className="w-px h-5 bg-border shrink-0" />
          {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map((type) => {
            const isActive = filterMealTypes.has(type);
            return (
              <Button
                key={type}
                variant={isActive ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  setFilterMealTypes(prev => {
                    const next = new Set(prev);
                    if (next.has(type)) next.delete(type);
                    else next.add(type);
                    return next;
                  });
                }}
                className="text-xs h-7 shrink-0"
              >
                <Emoji e={getMealTypeEmoji(type)} /> {type.charAt(0).toUpperCase() + type.slice(1)}
              </Button>
            );
          })}
        </FilterBar>

        <div className="flex-1 overflow-y-auto p-4">
          {loading ? (
            <PageLoader />
          ) : (
            <div className="max-w-3xl mx-auto flex flex-col gap-6">
              {isCurrentWeek && (() => {
                // What is for dinner tonight, first (#882).
                const todayKey = orderedDays.find((_, i) => format(addDays(currentWeek, i), 'yyyy-MM-dd') === format(today, 'yyyy-MM-dd'));
                const tonight = todayKey ? (mealsByDay[todayKey] || []).find((m) => m.mealType === 'dinner') ?? (mealsByDay[todayKey] || [])[0] : undefined;
                return tonight ? (
                  <p className="m-0 text-title" style={{ fontFamily: 'var(--font-display)' }} data-meals-tonight>
                    Tonight: {tonight.name}
                  </p>
                ) : null;
              })()}
              {orderedDays.map((day, offset) => {
                const dayDate = addDays(currentWeek, offset);
                const allDayMeals = mealsByDay[day] || [];
                const dayMeals = filterMealTypes.size > 0 ? allDayMeals.filter(m => filterMealTypes.has(m.mealType)) : allDayMeals;
                const isDayToday = format(dayDate, 'yyyy-MM-dd') === format(today, 'yyyy-MM-dd');
                const isPast = isBefore(dayDate, today) && !isDayToday;
                return (
                  <DayRow key={day} day={day} date={dayDate} meals={dayMeals} isToday={isDayToday} isPast={isPast} forecast={weather?.forecast}
                    isTomorrow={format(dayDate, 'yyyy-MM-dd') === format(addDays(today, 1), 'yyyy-MM-dd')}
                    recipeImage={(id) => recipes.find((r) => r.id === id)?.imageUrl ?? null}
                    onAddMeal={() => handleAddWithAuth(day)}
                    onMarkCooked={markCooked} onUnmarkCooked={unmarkCooked}
                    onEdit={setEditingMeal} onDelete={deleteMeal} onDropMeal={handleDropMeal} />
                );
              })}
            </div>
          )}
        </div>

        {showAddModal && (
          <MealModal
            weekOf={weekOfString}
            defaultDay={selectedDay || orderedDays[0]}
            dayOptions={orderedDays}
            recipes={recipes}
            onClose={() => { setShowAddModal(false); setSelectedDay(null); }}
            onSave={(meal) => { addMeal(meal); setShowAddModal(false); setSelectedDay(null); }}
          />
        )}
        {editingMeal && (
          <MealModal
            weekOf={weekOfString}
            meal={editingMeal}
            dayOptions={orderedDays}
            recipes={recipes}
            onClose={() => setEditingMeal(null)}
            onSave={(updates) => { editMeal(editingMeal.id, updates); setEditingMeal(null); }}
          />
        )}
        {showSyncModal && (
          <RecipeSyncModal entity="meals" onClose={() => setShowSyncModal(false)} onSynced={refresh} />
        )}
      </div>
      <ConfirmDialog {...confirmDialogProps} />
    </PageWrapper>
  );
}


function DayRow({ day, date, meals, isToday, isTomorrow, isPast, forecast, recipeImage, onAddMeal, onMarkCooked, onUnmarkCooked, onEdit, onDelete, onDropMeal }: {
  day: Meal['dayOfWeek']; date: Date; meals: Meal[]; isToday: boolean; isTomorrow?: boolean; isPast: boolean; forecast?: ForecastDay[];
  recipeImage?: (recipeId: string) => string | null;
  onAddMeal: () => void; onMarkCooked: (id: string) => void; onUnmarkCooked: (id: string) => void;
  onEdit: (meal: Meal) => void; onDelete: (id: string) => void; onDropMeal: (id: string, day: Meal['dayOfWeek']) => void;
}) {
  const [dragOver, setDragOver] = React.useState(false);
  return (
    <div
      data-meal-day={day}
      // A day is a heading and quiet rows, not a box (#882).
      className={cn(
        'rounded-2xl transition-colors',
        isPast && !isToday && 'opacity-70',
        dragOver && 'bg-foreground/[0.06]',
      )}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); const id = e.dataTransfer.getData('text/meal-id'); if (id) onDropMeal(id, day); }}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-baseline gap-3">
          <h3 className="m-0 text-title font-medium capitalize" style={{ fontFamily: 'var(--font-display)' }} data-meals-day-heading>
            {isToday ? 'Today' : isTomorrow ? 'Tomorrow' : day}
          </h3>
          <span className="text-caption text-muted-foreground">{format(date, 'MMM d')}</span>
          <DayForecast date={date} isPast={isPast} forecast={forecast} />
        </div>
        <Button variant="ghost" size="sm" onClick={onAddMeal} className="h-7 text-xs"><Plus className="h-3 w-3 mr-1" /> Add</Button>
      </div>
      {meals.length === 0 ? (
        <p className="m-0 px-3 text-body text-muted-foreground">Nothing planned</p>
      ) : (
        <div className="space-y-2">
          {meals.map((meal) => (
            <MealCard key={meal.id} meal={meal} image={meal.recipeId ? recipeImage?.(meal.recipeId) ?? null : null}
              onMarkCooked={() => onMarkCooked(meal.id)} onUnmarkCooked={() => onUnmarkCooked(meal.id)}
              onEdit={() => onEdit(meal)} onDelete={() => onDelete(meal.id)} onDropMeal={onDropMeal} />
          ))}
        </div>
      )}
    </div>
  );
}


function MealCard({ meal, image, onMarkCooked, onUnmarkCooked, onEdit, onDelete, onDropMeal }: {
  meal: Meal; image?: string | null; onMarkCooked: () => void; onUnmarkCooked: () => void; onEdit: () => void; onDelete: () => void;
  onDropMeal?: (id: string, day: Meal['dayOfWeek']) => void;
}) {
  const isCooked = !!meal.cookedAt;
  const totalTime = (meal.prepTime || 0) + (meal.cookTime || 0);
  const { ref: touchRef, dragging: touchDragging } = useMealTouchDrag<HTMLDivElement>(meal.id, onDropMeal);

  return (
    <div
      draggable onDragStart={(e) => { e.dataTransfer.setData('text/meal-id', meal.id); e.dataTransfer.effectAllowed = 'move'; }}
      ref={touchRef}
      data-meal-row
      // A quiet row: no border or card, at least 56px (#882, #932).
      className={cn(
        'flex min-h-[56px] items-center gap-3 rounded-2xl px-3 py-2',
        'hover:bg-foreground/[0.04] transition-colors group cursor-grab active:cursor-grabbing',
        isCooked && 'opacity-60',
        touchDragging && 'opacity-50 scale-95'
      )}
    >
      {image ? (
        // The recipe's photo, when the meal is linked to one.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={image} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" data-meal-photo />
      ) : (
        <span className="text-lg shrink-0"><Emoji e={getMealTypeEmoji(meal.mealType)} /></span>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className={cn('text-body', isCooked && 'line-through text-muted-foreground')}>{meal.name}</span>
          <span className="text-caption capitalize text-muted-foreground" data-meal-type>{meal.mealType}</span>
          {totalTime > 0 && <div className="flex items-center gap-1 text-xs text-muted-foreground"><Clock className="h-3 w-3" /><span>{totalTime}m</span></div>}
          {meal.recipeId && (
            <Link href={`/recipes?recipe=${meal.recipeId}`} className="text-primary hover:underline text-xs flex items-center gap-1">
              Recipe <BookOpen className="h-3 w-3" />
            </Link>
          )}
          {meal.recipeUrl && !meal.recipeId && (
            <a href={meal.recipeUrl} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline text-xs flex items-center gap-1">
              Recipe <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
        {/* One line (#1020): a recipe's description can be the whole recipe;
            the full text is on the recipe. */}
        {meal.description && <p className="mt-0.5 truncate text-xs text-muted-foreground" title={meal.description} data-meal-description>{meal.description}</p>}
        {isCooked && meal.cookedBy && (
          <div className="flex items-center gap-1 mt-1">
            <CheckCircle2 className="h-3 w-3 text-success" />
            <UserAvatar name={meal.cookedBy.name} color={meal.cookedBy.color} size="sm" className="h-6 w-6 text-4xs" />
            <span className="text-xs text-muted-foreground">{meal.cookedBy.name} cooked this</span>
          </div>
        )}
      </div>
      {/* Tailwind v4 only applies group-hover on devices that can hover, so a
          touchscreen never reveals these. pointer-coarse keeps them visible there. */}
      <div className="flex items-center gap-1">
        {isCooked ? (
          <Button variant="ghost" size="icon" onClick={onUnmarkCooked} className="h-7 w-7 opacity-0 group-hover:opacity-100 max-md:opacity-60 pointer-coarse:opacity-60 transition-opacity" title="Undo cooked"><Undo2 className="h-4 w-4" /></Button>
        ) : (
          <Button variant="ghost" size="icon" onClick={onMarkCooked} className="h-7 w-7 opacity-0 group-hover:opacity-100 max-md:opacity-60 pointer-coarse:opacity-60 transition-opacity" title="Mark as cooked"><CheckCircle2 className="h-4 w-4" /></Button>
        )}
        <Button variant="ghost" size="icon" onClick={onEdit} className="h-7 w-7 opacity-0 group-hover:opacity-100 max-md:opacity-60 pointer-coarse:opacity-60 transition-opacity" aria-label="Edit meal"><Edit2 className="h-3 w-3" /></Button>
        <Button variant="ghost" size="icon" onClick={onDelete} className="h-7 w-7 text-destructive opacity-0 group-hover:opacity-100 max-md:opacity-60 pointer-coarse:opacity-60 transition-opacity" aria-label="Delete meal"><Trash2 className="h-3 w-3" /></Button>
      </div>
    </div>
  );
}


export function MealModal({ weekOf, meal, defaultDay, dayOptions, recipes, onClose, onSave }: {
  weekOf: string;
  meal?: Meal;
  defaultDay?: Meal['dayOfWeek'];
  dayOptions: readonly Meal['dayOfWeek'][];
  recipes: Recipe[];
  onClose: () => void;
  onSave: (meal: Record<string, unknown>) => void;
}) {
  const [name, setName] = useState(meal?.name || '');
  const [description, setDescription] = useState(meal?.description || '');
  const initialDay: Meal['dayOfWeek'] = meal?.dayOfWeek || defaultDay || dayOptions[0] || 'sunday';
  // A new meal can go on several days at once (#1496); an edit moves one meal.
  const [days, setDays] = useState<Meal['dayOfWeek'][]>([initialDay]);
  const pickDay = (option: Meal['dayOfWeek']) => {
    if (meal) { setDays([option]); return; }
    setDays((prev) => prev.includes(option)
      ? (prev.length > 1 ? prev.filter((d) => d !== option) : prev)
      : dayOptions.filter((d) => d === option || prev.includes(d)));
  };
  const [mealType, setMealType] = useState<Meal['mealType']>(meal?.mealType || 'dinner');
  // A new meal can repeat (#1572), counted from its (first) day.
  const { displayTimezone } = useTimeFormat();
  const [repeat, setRepeat] = useState<Repeat>({ kind: 'none' });
  const repeatStart = mealDate(weekOf, days[0] ?? initialDay);
  const [mealTime, setMealTime] = useState<string>(meal?.mealTime || '');
  const [prepTime, setPrepTime] = useState(meal?.prepTime?.toString() || '');
  const [cookTime, setCookTime] = useState(meal?.cookTime?.toString() || '');
  const [recipeUrl, setRecipeUrl] = useState(meal?.recipeUrl || '');
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null);
  const [showRecipePicker, setShowRecipePicker] = useState(false);
  const [recipeSearch, setRecipeSearch] = useState('');

  const filteredRecipes = React.useMemo(() => {
    if (!recipeSearch.trim()) return recipes.slice(0, 20);
    const search = recipeSearch.toLowerCase();
    return recipes.filter(r =>
      r.name.toLowerCase().includes(search) ||
      r.cuisine?.toLowerCase().includes(search) ||
      r.category?.toLowerCase().includes(search)
    ).slice(0, 20);
  }, [recipes, recipeSearch]);

  const selectRecipe = (recipe: Recipe) => {
    setSelectedRecipeId(recipe.id);
    setName(recipe.name);
    setDescription(recipe.description || '');
    setPrepTime(recipe.prepTime?.toString() || '');
    setCookTime(recipe.cookTime?.toString() || '');
    setRecipeUrl(recipe.url || '');
    setShowRecipePicker(false);
    setRecipeSearch('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSave({
      name: name.trim(), description: description.trim() || undefined, weekOf, dayOfWeek: days[0], mealType,
      ...(meal ? {} : { daysOfWeek: days }),
      ...(meal || repeat.kind === 'none' ? {} : {
        repeat: repeat.kind === 'custom' ? buildRepeatRule(repeat.spec, repeatStart, true, displayTimezone) : repeat.rule,
      }),
      mealTime: mealTime || null,
      prepTime: prepTime ? parseInt(prepTime) : undefined, cookTime: cookTime ? parseInt(cookTime) : undefined,
      recipeUrl: recipeUrl.trim() || undefined, recipeId: selectedRecipeId || undefined,
    });
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 pb-20 md:pb-0" onClick={onClose}>
      {/* A dialog to assistive tech, and to the phone's round button, which hides under it (#1028). */}
      <div role="dialog" aria-modal="true" aria-labelledby="meal-modal-title" className="bg-card rounded-lg p-6 max-w-md w-full mx-4 shadow-lg border border-border max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <h2 id="meal-modal-title" className="text-lg font-bold">{meal ? 'Edit Meal' : 'Add Meal'}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X className="h-4 w-4" /></Button>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Recipe Picker */}
          {recipes.length > 0 && (
            <div>
              <label className="text-sm font-medium flex items-center gap-2">
                <ChefHat className="h-4 w-4" />
                From Recipe (optional)
              </label>
              {showRecipePicker ? (
                <div className="mt-1 border border-border rounded-md bg-background">
                  <div className="p-2 border-b border-border">
                    <div className="relative">
                      <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        value={recipeSearch}
                        onChange={(e) => setRecipeSearch(e.target.value)}
                        placeholder="Search recipes..."
                        autoCapitalize="none"
                        className="pl-8 h-8"
                        autoFocus
                      />
                    </div>
                  </div>
                  <ScrollArea className="h-48">
                    <div className="p-1">
                      {filteredRecipes.length === 0 ? (
                        <EmptyState size="sm" title="No recipes found" />
                      ) : (
                        filteredRecipes.map((recipe) => (
                          <button
                            key={recipe.id}
                            type="button"
                            onClick={() => selectRecipe(recipe)}
                            className="w-full text-left px-3 py-2 rounded-md hover:bg-accent text-sm flex items-center gap-2"
                          >
                            <div className="flex-1 min-w-0">
                              <div className="font-medium truncate">{recipe.name}</div>
                              {(recipe.cuisine || recipe.category) && (
                                <div className="text-xs text-muted-foreground truncate">
                                  {[recipe.cuisine, recipe.category].filter(Boolean).join(' • ')}
                                </div>
                              )}
                            </div>
                            {(recipe.prepTime || recipe.cookTime) && (
                              <div className="text-xs text-muted-foreground flex items-center gap-1 shrink-0">
                                <Clock className="h-3 w-3" />
                                {(recipe.prepTime || 0) + (recipe.cookTime || 0)}m
                              </div>
                            )}
                          </button>
                        ))
                      )}
                    </div>
                  </ScrollArea>
                  <div className="p-2 border-t border-border">
                    <Button type="button" variant="ghost" size="sm" className="w-full" onClick={() => setShowRecipePicker(false)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full mt-1 justify-start"
                  onClick={() => setShowRecipePicker(true)}
                >
                  {selectedRecipeId ? (
                    <span className="flex items-center gap-2">
                      <ChefHat className="h-4 w-4 text-primary" />
                      {recipes.find(r => r.id === selectedRecipeId)?.name || 'Selected recipe'}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Choose a recipe...</span>
                  )}
                </Button>
              )}
            </div>
          )}
          <div><label className="text-sm font-medium">Name</label><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Meal name..." autoFocus={recipes.length === 0} /></div>
          <div><label className="text-sm font-medium">Description (optional)</label><Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Any details..." /></div>
          <div>
            <label className="text-sm font-medium">{meal ? 'Day' : 'Days'}</label>
            <div className="grid grid-cols-4 gap-2 mt-1" role="group" aria-label={meal ? 'Day' : 'Days'}>
              {dayOptions.map((option) => (
                <Button key={option} type="button" variant={days.includes(option) ? 'default' : 'outline'} size="sm" onClick={() => pickDay(option)}
                  aria-pressed={days.includes(option)} aria-label={option[0]!.toUpperCase() + option.slice(1)} data-meal-day={option}
                  className="capitalize text-xs">{option.slice(0, 3)}</Button>
              ))}
            </div>
            {!meal && <p className="text-xs text-muted-foreground mt-1">Pick more than one day to put the meal on each, such as leftovers.</p>}
          </div>
          {/* Repeat (#1572): each picked day repeats on its own. */}
          {!meal && (
            <div data-meal-repeat>
              <label className="text-sm font-medium">Repeat</label>
              <RepeatPicker value={repeat} onChange={setRepeat} startKey={repeatStart} timeZone={displayTimezone} />
              {repeat.kind !== 'none' && (
                <p className="text-xs text-muted-foreground mt-1">
                  {days.length > 1 ? 'Each day you picked repeats.' : 'It goes on the planner ahead of time.'} Delete one to choose between that meal and every later one.
                </p>
              )}
            </div>
          )}
          <div>
            <label className="text-sm font-medium">Meal Type</label>
            <div className="flex gap-2 mt-1 flex-wrap">
              {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map((type) => (
                <Button key={type} type="button" variant={mealType === type ? 'default' : 'outline'} size="sm" onClick={() => setMealType(type)} className="capitalize">
                  <Emoji e={getMealTypeEmoji(type)} /> {type}
                </Button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-sm font-medium">Time of day (optional)</label>
            <Input
              type="time"
              value={mealTime}
              onChange={(e) => setMealTime(e.target.value)}
              className="mt-1"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Defaults: breakfast 7am, lunch 12pm, snack 3pm, dinner 6pm.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div><label className="text-sm font-medium">Prep Time (min)</label><Input type="number" value={prepTime} onChange={(e) => setPrepTime(e.target.value)} placeholder="15" min="0" /></div>
            <div><label className="text-sm font-medium">Cook Time (min)</label><Input type="number" value={cookTime} onChange={(e) => setCookTime(e.target.value)} placeholder="30" min="0" /></div>
          </div>
          <div><label className="text-sm font-medium">Recipe URL (optional)</label><Input type="url" value={recipeUrl} onChange={(e) => setRecipeUrl(e.target.value)} placeholder="https://..." /></div>
          <div className="flex justify-end gap-2 pt-4">
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!name.trim()}>{meal ? 'Save Changes' : 'Add Meal'}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
