'use client';

import { usePageAdd } from '@/lib/hooks/usePageAdd';
import { useHydrated } from '@/lib/hooks/useStoredValue';
import { CalendarSkeleton } from './CalendarSkeleton';
import { FAMILY_COLOR } from '@/lib/constants/memberColors';
import { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { format, startOfWeek, endOfWeek, startOfMonth, endOfMonth, addDays, addWeeks } from 'date-fns';
import {
  DndContext,
  DragOverlay,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { useCalendarDragSensors } from '@/lib/hooks/useCalendarDragSensors';
import { toast } from '@/components/ui/use-toast';
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  CalendarCog,
  Merge,
  Plus,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useFamily, useTimeFormat } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { AddEventModal } from '@/components/modals';
import { EventSheet } from '@/components/calendar/EventSheet';
import { toEditableEvent } from '@/components/calendar/useEventSheet';
import { PersonMark } from '@/components/ui/PersonMark';
import { ManageCalendarsModal } from './ManageCalendarsModal';
import { PendingDeletionsModal } from './PendingDeletionsModal';
import { usePendingDeletions } from '@/lib/hooks/usePendingDeletions';
import { useCalendarSyncHealth } from '@/lib/hooks/useCalendarSyncHealth';
import { PageWrapper, SubpageHeader, FilterBar } from '@/components/layout';
const MonthView = lazy(() => import('@/components/calendar/MonthView').then(m => ({ default: m.MonthView })));
const WeekView = lazy(() => import('@/components/calendar/WeekView').then(m => ({ default: m.WeekView })));
const MultiWeekView = lazy(() => import('@/components/calendar/MultiWeekView').then(m => ({ default: m.MultiWeekView })));
const ThreeMonthView = lazy(() => import('@/components/calendar/ThreeMonthView').then(m => ({ default: m.ThreeMonthView })));
const DayViewSideBySide = lazy(() => import('@/components/calendar/DayViewSideBySide').then(m => ({ default: m.DayViewSideBySide })));
const WeekVerticalView = lazy(() => import('@/components/calendar/WeekVerticalView').then(m => ({ default: m.WeekVerticalView })));
const AgendaView = lazy(() => import('@/components/calendar/AgendaView').then(m => ({ default: m.AgendaView })));
import { useCalendarViewData } from './useCalendarViewData';
import { useCalendarNotes } from '@/lib/hooks/useCalendarNotes';
import { useDayBucketsForRange } from '@/lib/hooks/useDayBucketsForRange';
import type { DayBucket } from '@/lib/hooks/useWeekViewData';
import type { CalendarEvent } from '@/types/calendar';
import { WeekItemCard, choreStripeColor } from '@/components/calendar/cells';
import { useIsMobile, useSwipeNavigation, useCalendarSources } from '@/lib/hooks';
import { useAuth } from '@/components/providers';
import { useWeekStartsOn } from '@/lib/hooks/useWeekStartsOn';
import { useWeekMutations } from '@/lib/hooks/useWeekMutations';
import { ViewMenu } from './ViewMenu';
import { ViewOptionsMenu } from './ViewOptionsMenu';
import { useChores } from '@/lib/hooks/useChores';
import { useTasks } from '@/lib/hooks/useTasks';
import { useMeals } from '@/lib/hooks/useMeals';
import { useRecipes } from '@/lib/hooks/useRecipes';
import { useTaskLists } from '@/lib/hooks/useTaskLists';
import { useResetOn } from '@/lib/hooks/useResetOn';
import { ChoreModal } from '@/app/chores/ChoreModal';
import { TaskModal } from '@/app/tasks/TaskModal';
import { useChoreModals } from '@/app/chores/useChoreModals';
import type { OverlayItemRef } from '@/components/calendar/cells';
import type { Chore, Task, Meal } from '@/types';
import { formatDisplayTime } from '@/lib/utils/timeFormat';
import { readResponseError } from '@/lib/utils/responseError';

const MEAL_TYPE_ORDER = { breakfast: 0, lunch: 1, snack: 2, dinner: 3 } as const;
const EMPTY_EVENTS: CalendarEvent[] = [];

/**
 * Sorts meals by mealType so the day's stack reads breakfast → lunch → snack →
 * dinner regardless of insertion order. Stable for equal mealType values.
 */
function sortMealsByType<T extends { mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack' }>(
  meals: T[],
): T[] {
  return [...meals].sort((a, b) => MEAL_TYPE_ORDER[a.mealType] - MEAL_TYPE_ORDER[b.mealType]);
}

// Lazy-loaded MealModal — pulled from MealsView so the meal-edit modal can
// be opened directly from the calendar without yanking in all of MealsView.
const MealModal = lazy(() => import('@/app/meals/MealsView').then(m => ({ default: m.MealModal })));

/**
 * The calendar reads its view, display mode and options from this browser's
 * storage, which the server cannot see. So the server and the browser's first
 * render both show the skeleton, and the calendar draws once hydrated (#479):
 * otherwise the server drew the default view, the browser its saved one, and
 * React threw the server's away.
 */
export function CalendarView() {
  const hydrated = useHydrated();
  return hydrated ? <CalendarViewHydrated /> : <CalendarSkeleton />;
}

function CalendarViewHydrated() {
  const t = useTranslations('calendar');
  const { activeUser, requireAuth } = useAuth();
  const { members: familyMembers } = useFamily();
  const { weekStartsOn } = useWeekStartsOn();
  // Drives the "Connect a calendar" empty-state CTA below — calendar setup
  // moved out of the onboarding wizard onto this page, so a brand-new
  // household with zero calendar sources needs a clear way in.
  const { calendars: calendarSources, loading: calendarSourcesLoading } = useCalendarSources();
  const hasNoCalendarSources = !calendarSourcesLoading && calendarSources.length === 0;
  const {
    currentDate, setCurrentDate,
    viewType, setViewType,
    weeksBordered, setWeeksBordered,
    displayMode, setDisplayMode,
    hideWeekends, setHideWeekends,
    overlays, setOverlays,
    selectedEvent, setSelectedEvent,
    showAddEvent, setShowAddEvent,
    editingEvent, setEditingEvent,
    selectedCalendarIds,
    calendarGroups,
    toggleCalendar,
    mergedView, setMergedView,
    events, loading, error, refreshEvents,
    goToToday, goToPrevious, goToNext, getDateRangeTitle,
  } = useCalendarViewData();
  // The event whose fields prefill a new one (#1491).
  const [copyingEvent, setCopyingEvent] = useState<CalendarEvent | null>(null);
  // A spinner only while there is nothing to show: paging into the next
  // quarter fetches its window behind the events already on screen (#1082).
  const firstLoad = loading && events.length === 0;

  // Date range covered by the active view — used by useDayBucketsForRange to
  // know which days need meal/chore/task buckets prepared.
  const { rangeFrom, rangeTo } = useMemo(() => {
    switch (viewType) {
      case 'agenda':
        return { rangeFrom: new Date(), rangeTo: addDays(new Date(), 30) };
      case 'day':
        return { rangeFrom: currentDate, rangeTo: currentDate };
      case 'week':
      case 'weekVertical': {
        const ws = startOfWeek(currentDate, { weekStartsOn });
        return { rangeFrom: ws, rangeTo: addDays(ws, 6) };
      }
      case 'multiWeek': {
        const ws = startOfWeek(currentDate, { weekStartsOn });
        return { rangeFrom: ws, rangeTo: endOfWeek(addWeeks(ws, 1), { weekStartsOn }) };
      }
      case 'month':
      case 'threeMonth': {
        const ms = startOfWeek(startOfMonth(currentDate), { weekStartsOn });
        const me = endOfWeek(endOfMonth(currentDate), { weekStartsOn });
        return { rangeFrom: ms, rangeTo: me };
      }
    }
  }, [viewType, currentDate, weekStartsOn]);

  // Build per-day buckets in cards mode regardless of which overlay checkboxes
  // are on — the bucket also carries weather, which should always render.
  // Per-overlay flags below decide whether each stream actually populates.
  const cardsMode = displayMode === 'cards';
  const overlaysActive = cardsMode;

  const { bucketsByDate, refresh: refreshBuckets } = useDayBucketsForRange({
    from: rangeFrom,
    to: rangeTo,
    overlays: {
      events: false, // events come from CalendarView's filtered list, not the bucket
      meals: cardsMode && overlays.meals,
      chores: cardsMode && overlays.chores,
      tasks: cardsMode && overlays.tasks,
    },
    externalEvents: events,
  });

  // Meals are tied to the Family calendar pill: when Family is filtered out,
  // hide the day's meals from every view. If no Family group exists (single-
  // user setups), default to showing meals.
  const familyGroup = useMemo(
    () => calendarGroups.find((g) => g.name === 'Family'),
    [calendarGroups],
  );
  const showAll = selectedCalendarIds.has('all');
  const familyVisible = useMemo(() => {
    if (!familyGroup) return true;
    return showAll || selectedCalendarIds.has(familyGroup.id);
  }, [familyGroup, selectedCalendarIds, showAll]);
  const mealColor = familyGroup?.color ?? FAMILY_COLOR;

  // Set of family-member user IDs whose calendar pill is currently selected.
  // Used to filter chores/tasks by their `assignedTo` so the profile pills
  // toggle assigned chores/tasks alongside that user's events.
  const selectedUserIds = useMemo(() => {
    const ids = new Set<string>();
    for (const g of calendarGroups) {
      if (!g.userId) continue;
      if (showAll || selectedCalendarIds.has(g.id)) ids.add(g.userId);
    }
    return ids;
  }, [calendarGroups, selectedCalendarIds, showAll]);

  // Honour the Events overlay checkbox: when off, suppress all event cards.
  // Day buckets keep weather + meals/chores/tasks, so other overlays still work.
  const visibleEvents = overlays.events ? events : EMPTY_EVENTS;

  // Sorted, pill-filtered buckets. Meals follow the Family pill; chores/tasks
  // follow the assigned user's pill (unassigned items show whenever Family is
  // visible so they aren't lost when only user pills are selected).
  const filteredBucketsByDate = useMemo(() => {
    const next = new Map<string, typeof bucketsByDate extends Map<string, infer V> ? V : never>();
    for (const [key, bucket] of bucketsByDate.entries()) {
      const meals = familyVisible ? sortMealsByType(bucket.meals) : [];
      const chores = bucket.chores.filter((c) => {
        if (showAll) return true;
        if (!c.assignedTo) return familyVisible;
        return selectedUserIds.has(c.assignedTo.id);
      });
      const tasks = bucket.tasks.filter((t) => {
        if (showAll) return true;
        if (!t.assignedTo) return familyVisible;
        return selectedUserIds.has(t.assignedTo.id);
      });
      next.set(key, { ...bucket, meals, chores, tasks });
    }
    return next;
  }, [bucketsByDate, familyVisible, selectedUserIds, showAll]);

  const refreshAll = useMemo(() => async () => {
    await Promise.all([refreshEvents(), refreshBuckets()]);
  }, [refreshEvents, refreshBuckets]);

  const { moveChore, moveTask, moveMeal, moveEvent } = useWeekMutations({ refresh: refreshAll });

  const dndSensors = useCalendarDragSensors();

  const [moveError, setMoveError] = useState<string | null>(null);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);

  // In-page edit modals for overlay items (meals/chores/tasks) so a click on
  // a calendar card opens the same modal that lives on the feature page.
  const [editingChore, setEditingChore] = useState<Chore | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editingMeal, setEditingMeal] = useState<Meal | null>(null);
  const [showManageCalendars, setShowManageCalendars] = useState(false);

  // A revoked or expired grant stops sync silently — the calendar just goes
  // stale. Surface it here, next to the pending-deletions badge, and send the
  // tap straight to the Manage panel where the Reconnect button already lives.
  const { needsReauth, provider: stalledProvider } = useCalendarSyncHealth();
  const [showPendingReview, setShowPendingReview] = useState(false);
  const { pending, count: pendingCount, apply: applyPending, refresh: refreshPending } = usePendingDeletions();

  // Deep link: /calendar?manage=calendars opens the Manage panel (used by the
  // Integrations settings cards after connecting a Google/CalDAV account).
  const searchParams = useSearchParams();
  const manageParam = searchParams?.get('manage') ?? null;
  useResetOn(manageParam, () => {
    if (manageParam === 'calendars') setShowManageCalendars(true);
  });

  // Live data for the modals. The bucket carries lightweight summaries; the
  // modals need full records (e.g. meal recipe URL, chore startDay), which
  // these hooks load on demand.
  const { chores: allChoresList, refresh: refreshAllChores } = useChores({
    showDisabled: true,
    includeFuture: true,
    enabled: overlaysActive && (overlays.chores || overlays.tasks),
  });
  const { tasks: allTasksList, refresh: refreshAllTasks } = useTasks({
    showCompleted: true,
    enabled: overlaysActive && overlays.tasks,
  });
  const { meals: allMealsList, refresh: refreshAllMeals } = useMeals({
    enabled: overlaysActive && overlays.meals,
  });
  const { recipes } = useRecipes();
  const { lists: taskLists } = useTaskLists();

  const { saveEditedChore, saveNewChore } = useChoreModals({
    refreshChores: refreshAllChores,
    setShowAddModal: () => {},
    setEditingChore,
    deleteChore: () => {},
  });

  const handleOverlayItemClick = useMemo(
    () => (ref: { kind: 'meal' | 'chore' | 'task'; id: string }) => {
      if (ref.kind === 'chore') {
        const c = allChoresList.find((x) => x.id === ref.id);
        if (c) setEditingChore(c);
      } else if (ref.kind === 'task') {
        const t = allTasksList.find((x) => x.id === ref.id);
        if (t) setEditingTask(t);
      } else {
        const m = allMealsList.find((x) => x.id === ref.id);
        if (m) setEditingMeal(m);
      }
    },
    [allChoresList, allTasksList, allMealsList],
  );

  const handleDragStart = (e: DragStartEvent) => {
    const id = String(e.active.id);
    if (id.startsWith('__static__:')) return;
    setActiveDragId(id);
  };

  const handleDragEnd = async (e: DragEndEvent) => {
    setActiveDragId(null);
    setMoveError(null);
    const { active, over } = e;
    if (!over) return;
    const dragId = String(active.id);
    // Drop targets may carry a region suffix (e.g. `2026-04-30:body`) when
    // multiple drop zones share a date. Strip it before bucket lookup.
    const overId = String(over.id);
    const targetIso = overId.includes(':') ? overId.slice(0, overId.indexOf(':')) : overId;
    const colon = dragId.indexOf(':');
    if (colon === -1) return;
    const variant = dragId.slice(0, colon);
    const itemId = dragId.slice(colon + 1);

    const targetBucket = bucketsByDate.get(targetIso);
    if (!targetBucket) return;

    try {
      if (variant === 'chore') await moveChore(itemId, targetBucket.date);
      else if (variant === 'task') await moveTask(itemId, targetBucket.date);
      else if (variant === 'meal') await moveMeal(itemId, targetBucket.date);
      else if (variant === 'event') {
        const ev = events.find((e) => e.id === itemId);
        if (!ev) return;
        await moveEvent(ev, targetBucket.date);
      }
    } catch (err) {
      setMoveError(err instanceof Error ? err.message : t('errors.moveFailed'));
    }
  };

  const isMobile = useIsMobile();

  // Notes support for day and list views
  const [showNotes, setShowNotes] = useState(false);
  const notesSupported = viewType === 'day' || viewType === 'weekVertical';
  const notesDays = useMemo(() => {
    if (!notesSupported || !showNotes) return [];
    if (viewType === 'day') return [currentDate];
    const ws = startOfWeek(currentDate, { weekStartsOn });
    return Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  }, [notesSupported, showNotes, viewType, currentDate, weekStartsOn]);

  const notesFrom = notesDays.length > 0 ? format(notesDays[0]!, 'yyyy-MM-dd') : '';
  const notesTo = notesDays.length > 0 ? format(notesDays[notesDays.length - 1]!, 'yyyy-MM-dd') : '';
  const { notesByDate, upsertNote } = useCalendarNotes({
    from: notesFrom,
    to: notesTo,
    enabled: showNotes && notesSupported,
  });

  // Swipe navigation for touch devices
  const swipeRef = useSwipeNavigation<HTMLDivElement>({
    onSwipeLeft: goToNext,
    onSwipeRight: goToPrevious,
    threshold: 50,
  });

  const handleAddWithAuth = async () => {
    const user = await requireAuth(t('toolbar.addEvent'), t('toolbar.addEventAuth'));
    if (!user) return;
    setShowAddEvent(true);
  };
  // On a phone the round button is this page's Add (#1028).
  usePageAdd(t('toolbar.addEvent'), () => { void handleAddWithAuth(); });

  // Mobile is agenda-only.
  useEffect(() => {
    if (isMobile && viewType !== 'agenda') {
      setViewType('agenda');
    }
  }, [isMobile, viewType, setViewType]);

  return (
    <PageWrapper>
      <div className="h-page flex flex-col">
        <SubpageHeader
          icon={!isMobile ? <Calendar className="h-5 w-5 text-primary" /> : undefined}
          title={getDateRangeTitle()}
          // On a tablet the buttons are icons, so the date has room.
          wrapTitle
          actions={<>
            {needsReauth > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowManageCalendars(true)}
                className="h-9 border-warning/50 text-warning hover:bg-warning/10"
                title={`${stalledProvider ? `${stalledProvider} calendar sync` : 'Calendar sync'} has stopped — reconnect to resume`}
              >
                <AlertTriangle className="h-4 w-4 mr-1" />
                {needsReauth === 1 ? 'Sync paused' : `Sync paused (${needsReauth})`}
              </Button>
            )}
            {pendingCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowPendingReview(true)}
                className="h-9 border-warning/50 text-warning hover:bg-warning/10"
                title={t('toolbar.reviewTitle')}
                aria-label={t('toolbar.review', { count: pendingCount })}
              >
                <AlertTriangle className="h-4 w-4 mr-1" />
                <span className="md:max-xl:hidden">{t('toolbar.review', { count: pendingCount })}</span>
                <span className="hidden md:max-xl:inline">{pendingCount}</span>
              </Button>
            )}
            {isMobile ? null : (
              <>
                <Button variant="outline" size="sm" onClick={goToToday} className="h-9">{t('today')}</Button>
                <div className="flex items-center gap-1">
                  <Button variant="outline" size="icon" onClick={goToPrevious} aria-label={t('nav.previous')} className="h-9 w-9">
                    <ChevronLeft className="h-5 w-5" />
                  </Button>
                  <Button variant="outline" size="icon" onClick={goToNext} aria-label={t('nav.next')} className="h-9 w-9">
                    <ChevronRight className="h-5 w-5" />
                  </Button>
                </div>
              </>
            )}
            {/* View switcher dropdown — mobile is agenda-only and hides this. */}
            <div className="hidden md:flex">
              <ViewMenu
                viewType={viewType}
                onViewChange={setViewType}
              />
            </div>
            {/* Single gear popover replacing Notes/Grid/Cards/Hide-weekends/
                Overlays toggle buttons. */}
            <div className="hidden md:flex items-center gap-1">
              <ViewOptionsMenu
                displayMode={displayMode}
                onDisplayModeChange={setDisplayMode}
                weeksBordered={weeksBordered}
                onWeeksBorderedChange={setWeeksBordered}
                hideWeekends={hideWeekends}
                onHideWeekendsChange={setHideWeekends}
                showNotes={showNotes}
                onShowNotesChange={setShowNotes}
                // hideWeekends is currently only honored by MultiWeekView.
                // Only show the toggle when it has effect; expand here if/when
                // WeekView, WeekVerticalView, MonthView learn to respect it.
                weekendsApplicable={viewType === 'multiWeek'}
                notesApplicable={notesSupported}
                displayApplicable={viewType !== 'threeMonth'}
                overlays={overlays}
                onOverlaysChange={setOverlays}
                showOverlayRows={cardsMode}
                footer={!isMobile ? (
                  <button
                    type="button"
                    onClick={() => setShowManageCalendars(true)}
                    className="flex w-full min-h-[44px] items-center gap-2 rounded-md px-2 text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
                    data-calendar-manage
                  >
                    <CalendarCog className="h-4 w-4" />{t('toolbar.manageCalendars')}
                  </button>
                ) : undefined}
                onReset={() => {
                  setDisplayMode('inline');
                  setWeeksBordered(true);
                  setHideWeekends(false);
                  setShowNotes(false);
                  setMergedView(false);
                  setOverlays({ events: true, meals: true, chores: true, tasks: true });
                }}
              />
            </div>
            {/* One Add pill (#879), the height of the header's other
                buttons; Manage calendars lives in the menu. */}
            {!isMobile && (
              <Button size="sm" onClick={handleAddWithAuth} className="h-9" aria-label={t('toolbar.addEvent')} data-calendar-add-pill>
                <Plus className="h-4 w-4" /><span className="md:max-xl:hidden">{t('toolbar.addEvent')}</span>
              </Button>
            )}
          </>}
          // A phone hides the view options, so Manage calendars sits in the
          // header's menu instead (#1314).
          overflow={isMobile ? [
            { label: t('toolbar.manageCalendars'), icon: CalendarCog, onClick: () => setShowManageCalendars(true) },
          ] : undefined}
        />

        {!isMobile && calendarGroups.length > 0 && (
          <FilterBar>
            {/* A quiet row of person dots, not filled chips (#879): a shown
                calendar is its dot and name at full strength, a hidden one
                fades to a ring. */}
            <span className="text-caption text-muted-foreground shrink-0">{t('toolbar.show')}</span>
            <button
              type="button"
              onClick={() => toggleCalendar('all')}
              aria-pressed={selectedCalendarIds.has('all')}
              className={cn('min-h-[44px] rounded-full px-3 text-body transition-colors hover:bg-foreground/[0.06]',
                selectedCalendarIds.has('all') ? 'text-foreground font-medium' : 'text-muted-foreground')}
              data-calendar-filter="all"
            >
              {t('toolbar.all')}
            </button>
            {calendarGroups.map((group) => {
              const isSelected = selectedCalendarIds.has(group.id) || selectedCalendarIds.has('all');
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => toggleCalendar(group.id)}
                  aria-pressed={isSelected}
                  className={cn('flex min-h-[44px] items-center gap-2 rounded-full px-3 text-body transition-colors hover:bg-foreground/[0.06]',
                    isSelected ? 'text-foreground' : 'text-muted-foreground')}
                  data-calendar-filter={group.id}
                >
                  <PersonMark color={group.color} kind={isSelected ? 'dot' : 'ring'} className={isSelected ? undefined : 'h-3 w-3 border-2 opacity-60'} />
                  {group.name}
                </button>
              );
            })}
            {(viewType === 'weekVertical' || viewType === 'day') && calendarGroups.length > 1 && (
              <Button
                variant={mergedView ? 'secondary' : 'ghost'}
                size="sm"
                onClick={() => setMergedView(!mergedView)}
                className="gap-1 ml-auto"
                title={mergedView ? t('toolbar.splitHint') : t('toolbar.mergeHint')}
              >
                <Merge className="h-3.5 w-3.5" />
                {mergedView ? t('toolbar.split') : t('toolbar.merge')}
              </Button>
            )}
          </FilterBar>
        )}

        <div ref={swipeRef} className="flex-1 overflow-hidden p-4 min-h-0">
          {firstLoad && (
            <div className="h-full flex items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          )}
          {error && (
            <div className="h-full flex items-center justify-center">
              <p className="text-destructive">{t('errors.loadFailed', { error })}</p>
            </div>
          )}
          {!firstLoad && !error && hasNoCalendarSources && (
            <EmptyState
              icon={<CalendarCog />}
              title={t('empty.title')}
              description={t('empty.description')}
              action={
                <Button onClick={() => setShowManageCalendars(true)}>
                  <Plus className="h-4 w-4 mr-1" />
                  {t('empty.action')}
                </Button>
              }
            />
          )}
          {!firstLoad && !error && !hasNoCalendarSources && (
            <div className="h-full">
            {moveError && (
              <div className="mb-2 rounded border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {moveError}
              </div>
            )}
            <Suspense fallback={<div className="h-full flex items-center justify-center"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>}>
            <DndContext
              sensors={dndSensors}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onDragCancel={() => setActiveDragId(null)}
            >
              {viewType === 'agenda' && (
                <AgendaView
                  events={visibleEvents}
                  days={30}
                  bordered={weeksBordered}
                  onEventClick={setSelectedEvent}
                  displayMode={displayMode}
                  bucketsByDate={overlaysActive ? filteredBucketsByDate : undefined}
                  enableDnd={overlaysActive}
                  mealColor={mealColor}
                  onItemClick={handleOverlayItemClick}
                />
              )}
              {viewType === 'month' && (
                <MonthView currentDate={currentDate} events={visibleEvents} onEventClick={setSelectedEvent}
                  onDateClick={(date) => { setCurrentDate(date); setViewType('day'); }} bordered={weeksBordered} displayMode={displayMode}
                  bucketsByDate={overlaysActive ? filteredBucketsByDate : undefined}
                  enableDnd={overlaysActive}
                  onItemClick={handleOverlayItemClick}
                  showMonthHeader={false}
                />
              )}
              {viewType === 'week' && (
                <WeekView currentDate={currentDate} events={visibleEvents} onEventClick={setSelectedEvent} bordered={weeksBordered} displayMode={displayMode}
                  bucketsByDate={overlaysActive ? filteredBucketsByDate : undefined}
                  enableDnd={overlaysActive}
                  mealColor={mealColor}
                  onItemClick={handleOverlayItemClick}
                />
              )}
              {viewType === 'weekVertical' && (
                <WeekVerticalView
                  currentDate={currentDate}
                  events={visibleEvents}
                  calendarGroups={calendarGroups}
                  selectedCalendarIds={selectedCalendarIds}
                  mergedView={mergedView}
                  bordered={weeksBordered}
                  onEventClick={setSelectedEvent}
                  showNotes={showNotes}
                  notesByDate={notesByDate}
                  onNoteChange={activeUser ? upsertNote : undefined}
                  displayMode={displayMode}
                  bucketsByDate={overlaysActive ? filteredBucketsByDate : undefined}
                  enableDnd={overlaysActive}
                  mealColor={mealColor}
                  onItemClick={handleOverlayItemClick}
                />
              )}
              {viewType === 'multiWeek' && (
                /* The 2W grid compresses to fit the page and overflows into
                   popovers instead of growing taller than the viewport. */
                <MultiWeekView currentDate={currentDate} events={visibleEvents} onEventClick={setSelectedEvent} bordered={weeksBordered} displayMode={displayMode}
                  bucketsByDate={overlaysActive ? filteredBucketsByDate : undefined}
                  enableDnd={overlaysActive}
                  hideWeekends={hideWeekends}
                  mealColor={mealColor}
                  onItemClick={handleOverlayItemClick}
                />
              )}
              {viewType === 'threeMonth' && (
                <ThreeMonthView currentDate={currentDate} events={visibleEvents} onEventClick={setSelectedEvent}
                  onDateClick={(date) => { setCurrentDate(date); setViewType('month'); }} bordered={weeksBordered} />
              )}
              {viewType === 'day' && (
                <DayViewSideBySide
                  currentDate={currentDate}
                  events={visibleEvents}
                  calendarGroups={calendarGroups}
                  selectedCalendarIds={selectedCalendarIds}
                  mergedView={mergedView}
                  bordered={weeksBordered}
                  onEventClick={setSelectedEvent}
                  showNotes={showNotes}
                  notesByDate={notesByDate}
                  onNoteChange={activeUser ? upsertNote : undefined}
                  displayMode={displayMode}
                  bucketsByDate={overlaysActive ? filteredBucketsByDate : undefined}
                  enableDnd={overlaysActive}
                  mealColor={mealColor}
                  onItemClick={handleOverlayItemClick}
                />
              )}
              <DragOverlay dropAnimation={null}>
                {activeDragId ? (
                  <CalendarDragPreview dragId={activeDragId} bucketsByDate={filteredBucketsByDate} events={visibleEvents} mealColor={mealColor} />
                ) : null}
              </DragOverlay>
            </DndContext>
            </Suspense>
            </div>
          )}
        </div>

        {selectedEvent && (
          <EventSheet
            event={selectedEvent}
            onClose={() => setSelectedEvent(null)}
            onEdit={() => { setEditingEvent(selectedEvent); setSelectedEvent(null); }}
            onCopy={() => { setCopyingEvent(selectedEvent); setSelectedEvent(null); }}
            onDeleted={() => { setSelectedEvent(null); refreshEvents(); }}
            canHide={!activeUser || activeUser.role === 'parent'}
            onHiddenChange={() => { setSelectedEvent(null); refreshEvents(); }}
          />
        )}

        <AddEventModal
          open={showAddEvent || editingEvent !== null || copyingEvent !== null}
          onOpenChange={(open) => { if (!open) { setShowAddEvent(false); setEditingEvent(null); setCopyingEvent(null); } }}
          event={editingEvent ? toEditableEvent(editingEvent) : undefined}
          copyFrom={copyingEvent ? toEditableEvent(copyingEvent) : undefined}
          onEventCreated={() => { refreshEvents(); setShowAddEvent(false); setEditingEvent(null); setCopyingEvent(null); }}
        />

        {showManageCalendars && (
          <ManageCalendarsModal
            onClose={() => setShowManageCalendars(false)}
            onSynced={() => { refreshAll(); refreshPending(); }}
          />
        )}

        {showPendingReview && (
          <PendingDeletionsModal
            pending={pending}
            onApply={async (ids, action) => {
              const ok = await applyPending(ids, action);
              if (ok) refreshAll();
              return ok;
            }}
            onClose={() => setShowPendingReview(false)}
          />
        )}

        {editingChore && (
          <ChoreModal
            chore={editingChore}
            familyMembers={familyMembers}
            onClose={() => setEditingChore(null)}
            onSave={async (updated) => {
              await saveEditedChore(editingChore.id, updated);
              await refreshBuckets();
            }}
            onSaveCopy={async (copy) => {
              await saveNewChore(copy);
              setEditingChore(null);
              await refreshBuckets();
            }}
          />
        )}

        {editingTask && (
          <TaskModal
            task={editingTask}
            familyMembers={familyMembers}
            taskLists={taskLists}
            onClose={() => setEditingTask(null)}
            onSave={async (updated) => {
              try {
                const res = await fetch(`/api/tasks/${editingTask.id}`, {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    title: updated.title,
                    priority: updated.priority,
                    category: updated.category,
                    assignedTo: updated.assignedTo?.id,
                    dueDate: updated.dueDate,
                    dueTime: updated.dueTime,
                    completed: updated.completed,
                    listId: updated.listId,
                    recurrenceRule: updated.recurrenceRule ?? null,
                  }),
                });
                if (!res.ok) {
                  const { message } = await readResponseError(res, t('errors.updateTaskFailed'));
                  throw new Error(message);
                }
                await refreshAllTasks();
                await refreshBuckets();
              } catch (err) {
                toast({ title: err instanceof Error ? err.message : t('errors.updateTaskFailed'), variant: 'destructive' });
              } finally {
                setEditingTask(null);
              }
            }}
          />
        )}

        {editingMeal && (
          <Suspense fallback={null}>
            <MealModal
              meal={editingMeal}
              weekOf={editingMeal.weekOf}
              dayOptions={['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'] as const}
              recipes={recipes}
              onClose={() => setEditingMeal(null)}
              onSave={async (updates) => {
                try {
                  const res = await fetch(`/api/meals/${editingMeal.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(updates),
                  });
                  if (!res.ok) {
                    const { message } = await readResponseError(res, t('errors.updateMealFailed'));
                    throw new Error(message);
                  }
                  await refreshAllMeals();
                  await refreshBuckets();
                } catch (err) {
                  toast({ title: err instanceof Error ? err.message : t('errors.updateMealFailed'), variant: 'destructive' });
                } finally {
                  setEditingMeal(null);
                }
              }}
            />
          </Suspense>
        )}
      </div>
    </PageWrapper>
  );
}


const PRIORITY_COLORS = {
  high: '#ef4444',
  medium: '#f59e0b',
  low: '#3b82f6',
} as const;

const MEAL_FALLBACK_COLOR = '#10b981';

/**
 * Renders the dragged item as a portaled DragOverlay so it isn't clipped by
 * `overflow-hidden` ancestors on the calendar views (every cards-mode view
 * uses an outer scroll container that would otherwise hide the drag preview).
 */
function CalendarDragPreview({
  dragId,
  bucketsByDate,
  events,
  mealColor,
}: {
  dragId: string;
  bucketsByDate: Map<string, DayBucket>;
  events: CalendarEvent[];
  mealColor: string;
}) {
  const { timeFormat, displayTimezone } = useTimeFormat();
  const t = useTranslations('calendar');
  const colon = dragId.indexOf(':');
  if (colon === -1) return null;
  const variant = dragId.slice(0, colon) as 'meal' | 'chore' | 'task' | 'event';
  const itemId = dragId.slice(colon + 1);

  if (variant === 'event') {
    const ev = events.find((e) => e.id === itemId);
    if (!ev) return null;
    return (
      <div className="w-56 opacity-90">
        <WeekItemCard
          variant="event"
          size="sm"
          layout="column"
          stripeColor={ev.color}
          title={ev.title}
          timeLabel={ev.allDay ? t('allDay') : formatDisplayTime(ev.startTime, timeFormat, {}, displayTimezone)}
          subtitle={ev.location || ev.calendarName}
        />
      </div>
    );
  }

  for (const bucket of bucketsByDate.values()) {
    if (variant === 'meal') {
      const meal = bucket.meals.find((m) => String(m.id) === itemId);
      if (meal) {
        const stripeColor = mealColor;
        return (
          <div className="w-56 opacity-90">
            <WeekItemCard
              variant="meal"
              size="sm"
              layout="row"
              stripeColor={stripeColor}
              title={meal.name}
              timeLabel={meal.mealType}
              muted={Boolean(meal.cookedAt)}
            />
          </div>
        );
      }
    } else if (variant === 'chore') {
      const chore = bucket.chores.find((c) => String(c.id) === itemId);
      if (chore) {
        const stripeColor = choreStripeColor(chore, displayTimezone);
        return (
          <div className="w-56 opacity-90">
            <WeekItemCard
              variant="chore"
              size="sm"
              layout="row"
              stripeColor={stripeColor}
              title={chore.title}
              subtitle={chore.assignedTo?.name}
              muted={Boolean(chore.pendingApproval)}
            />
          </div>
        );
      }
    } else if (variant === 'task') {
      const task = bucket.tasks.find((t) => String(t.id) === itemId);
      if (task) {
        return (
          <div className="w-56 opacity-90">
            <WeekItemCard
              variant="task"
              size="sm"
              layout="row"
              stripeColor={PRIORITY_COLORS[task.priority]}
              title={task.title}
              subtitle={task.assignedTo?.name}
              muted={task.completed}
            />
          </div>
        );
      }
    }
  }
  return null;
}
