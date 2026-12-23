'use client';

import * as React from 'react';
import { Suspense, lazy, useState, useCallback, useEffect, useMemo, useRef } from 'react';

const VISIBLE_WIDGETS_KEY = 'prism-visible-widgets';
import { useRouter } from 'next/navigation';
import { AppShell, usePageDockRoomPx } from '@/components/layout/AppShell';
import { DashboardLayout, DashboardHeader, ScreenJobs } from '@/components/layout/DashboardGrid';
import { LayoutGridEditor, SCREENSAVER_THEME } from '@/components/layout/LayoutGridEditor';
import { useAuth, useFamily } from '@/components/providers';
import { useScreenSafeZones } from '@/lib/hooks/useScreenSafeZones';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useAutoHideUI } from '@/lib/hooks/useAutoHideUI';
import { useTaskLists } from '@/lib/hooks/useTaskLists';
import { useRecipes } from '@/lib/hooks/useRecipes';
import { useChoreModals } from '@/app/chores/useChoreModals';
import { toast } from '@/components/ui/use-toast';
import type { Chore, Task, Meal } from '@/types';
import { MobileDashboard } from './MobileDashboard';
import dynamic from 'next/dynamic';

const LayoutEditor = dynamic(() => import('@/components/layout/LayoutEditor').then(m => ({ default: m.LayoutEditor })), { ssr: false });
// ssr: false gives each modal its own Suspense boundary, so the first open
// doesn't suspend up to DashboardClient's full-screen loading fallback.
const AddTaskModal = dynamic(() => import('@/components/modals/AddTaskModal').then(m => ({ default: m.AddTaskModal })), { ssr: false });
const AddMessageModal = dynamic(() => import('@/components/modals/AddMessageModal').then(m => ({ default: m.AddMessageModal })), { ssr: false });
const AddChoreModal = dynamic(() => import('@/components/modals/AddChoreModal').then(m => ({ default: m.AddChoreModal })), { ssr: false });
const AddShoppingItemModal = dynamic(() => import('@/components/modals/AddShoppingItemModal').then(m => ({ default: m.AddShoppingItemModal })), { ssr: false });
// Edit modals — same pattern as CalendarView's overlay click-to-edit. Lazy-
// loaded so the dashboard initial bundle stays small.
const ChoreModal = lazy(() => import('@/app/chores/ChoreModal').then(m => ({ default: m.ChoreModal })));
const TaskModal = lazy(() => import('@/app/tasks/TaskModal').then(m => ({ default: m.TaskModal })));
const MealModal = lazy(() => import('@/app/meals/MealsView').then(m => ({ default: m.MealModal })));
import { WIDGET_REGISTRY } from '@/components/widgets/widgetRegistry';
import { renderScreensaverPreview } from '@/components/screensaver/ScreensaverWidgetPreview';
import { SCREENSAVER_WIDGET_CLASS, screensaverOutlineClass } from '@/components/screensaver/Screensaver';
import type { WidgetConfig } from '@/lib/hooks/useLayouts';
import { backgroundOf, shufflePool } from '@/lib/screenDay';
import type { ScreenPlan } from '@/lib/screenSwitches';
import { loadBase } from '@/lib/displays/displaySettingsSync';
import { screenEditLink } from '@/lib/displays/editPlace';
import { TodayScene, shoppingListId } from '@/components/today/TodayScene';
import { PhoneToday } from '@/components/today/PhoneToday';
import { isBuiltInView } from '@/lib/newLook';
import { TODAY_TEMPLATE } from '@/lib/constants/layoutTemplates';
import type { ChoreLike, TaskLike } from '@/lib/today/quietLines';
import { useEventSheet } from '@/components/calendar/useEventSheet';
import { usePinFreeEveryday, useWhoDidIt } from './useEveryday';
import { WidgetErrorBoundary } from '@/components/dashboard/WidgetErrorBoundary';
import { WidgetExpandProvider, useWidgetExpand } from '@/components/dashboard/WidgetExpandProvider';
import { useDashboardData } from './useDashboardData';
import { useDashboardLayout, editLink } from './useDashboardLayout';
import { PairScreenCard } from '@/components/displays/PairScreenCard';
import { remoteEditHost, setHostPlan } from '@/lib/displays/remoteEdit';
import { useScreenSchedule, zoomFor } from './useScreenSchedule';
import { useRemoveBirthday } from './useRemoveBirthday';
import { useIdleSwitchCheck } from '@/components/layout/useIdleSwitchCheck';
import { buildWidgetProps } from './useWidgetProps';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useConfirmDialog } from '@/lib/hooks/useConfirmDialog';
import { useResetOn } from '@/lib/hooks/useResetOn';
import { setDashboardShown, shownWhenIdle, useCalmIdle } from '@/components/screensaver/calmMode';
import { useScreenDay } from '@/components/screensaver/useScreenDay';
import { canvasLook } from '@/lib/ambient';
import { usePreviewScene } from '@/components/screensaver/useScene';
import { CanvasBackdrop, idleInk } from '@/components/screensaver/IdleBackdrop';
import { canvasCaption, canvasDarkness, type CanvasToggles } from '@/lib/canvasScene';
import { useViewportSize } from '@/lib/hooks/useViewportSize';
import { useScreensaverMotion } from '@/components/screensaver/useScreensaverMotion';

class WidgetBoundary extends React.Component<
  { name: string; children: React.ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 12, background: '#300', color: '#f88', fontSize: 12, overflow: 'auto' }}>
          <strong>{this.props.name} crashed:</strong>
          <pre style={{ whiteSpace: 'pre-wrap', marginTop: 4 }}>{this.state.error.message}</pre>
        </div>
      );
    }
    return this.props.children;
  }
}

export interface DashboardProps {
  weatherLocation?: string;
  className?: string;
  slug?: string;
}

export function Dashboard({
  weatherLocation,
  className,
  slug,
}: DashboardProps) {
  const router = useRouter();

  const { activeUser, requireAuth, clearActiveUser } = useAuth();
  const { confirm: confirmAction, dialogProps: confirmDialogProps } = useConfirmDialog();

  // Read cached visible widget IDs from localStorage for prioritized loading
  const [initialVisibleWidgets] = useState<Set<string> | undefined>(() => {
    if (typeof window !== 'undefined') {
      try {
        const saved = localStorage.getItem(VISIBLE_WIDGETS_KEY);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return new Set(parsed);
          }
        }
      } catch { /* ignore */ }
    }
    return undefined; // No cache → enable all hooks immediately
  });

  const data = useDashboardData(initialVisibleWidgets);

  const [showAddMessage, setShowAddMessage] = useState(false);
  const [showAddTask, setShowAddTask] = useState(false);
  const [showAddChore, setShowAddChore] = useState(false);
  const [showAddShopping, setShowAddShopping] = useState(false);

  // Edit modals for widget click-to-edit (mirrors the CalendarView overlay flow).
  const [editingChore, setEditingChore] = useState<Chore | null>(null);
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editingMeal, setEditingMeal] = useState<Meal | null>(null);

  const { members: familyMembers } = useFamily();
  const { lists: taskLists } = useTaskLists();
  const { recipes } = useRecipes();

  const { saveEditedChore, saveNewChore } = useChoreModals({
    refreshChores: data.chores.refresh,
    setShowAddModal: () => {},
    setEditingChore,
    deleteChore: () => {},
  });

  // A named screen's dashboard and switches pick which dashboard this page shows (#692, #1282).
  const editingRef = useRef(false);
  const schedule = useScreenSchedule({
    routeSlug: slug,
    layouts: data.layouts.allLayouts,
    loading: data.layouts.loading,
    editing: editingRef,
  });
  const layout = useDashboardLayout(data.layouts, schedule.slug);
  // In a screen's editor (#1282): the dashboard it shows and its switches,
  // held on the editor page, which sends them to the screen on Done.
  const editHost = remoteEditHost();
  const screenId = editHost?.displayId ?? null;
  const [screenPlan, setScreenPlan] = useState<ScreenPlan | null>(
    () => (editHost?.displayId ? { dashboardId: editHost.dashboardId, portraitDashboardId: editHost.portraitDashboardId ?? null, switches: editHost.switches } : null),
  );
  const changeScreenPlan = useCallback((plan: ScreenPlan) => {
    setScreenPlan(plan);
    setHostPlan(plan);
  }, []);
  // Another dashboard the canvas shows as it is saved, while Through the
  // day's slider stands in its switch (#1294). Only while editing.
  const [previewId, setPreviewId] = useState<string | null>(null);
  // Whether the device in use has a name; one that has none can be named in
  // the Screen tab, and then opens its own screen's editor.
  const [deviceNamed] = useState(() => !!loadBase()?.displayId);
  const activeLayoutId = layout.activeLayout?.id;
  const openNamedScreen = useCallback((displayId: string) => {
    (window.top ?? window).location.assign(screenEditLink(displayId, activeLayoutId));
  }, [activeLayoutId]);
  useEffect(() => { editingRef.current = layout.isEditing; }, [layout.isEditing]);
  useResetOn(layout.isEditing, () => setPreviewId(null));
  // In the frame of a phone editing this screen (#1153): say which dashboard
  // is on show, and when editing ends.
  const remote = editHost;
  const activeId = layout.activeLayout?.id;
  const activeIsDefault = layout.activeLayout?.isDefault ?? false;
  useEffect(() => {
    if (remote && activeId) remote.onDashboard(activeId, activeIsDefault);
  }, [remote, activeId, activeIsDefault]);
  const { handleSave, handleSaveAs, handleCancel } = layout;
  const onEditorSave = useCallback(async (name?: string) => {
    await handleSave(name);
    remote?.onFinish(true);
  }, [handleSave, remote]);
  const onEditorSaveAs = useCallback(async (opts?: Parameters<typeof handleSaveAs>[0]) => {
    await handleSaveAs(opts);
    remote?.onFinish(true);
  }, [handleSaveAs, remote]);
  const onEditorCancel = useCallback(() => {
    handleCancel();
    remote?.onFinish(false);
  }, [handleCancel, remote]);
  // Today is the built-in dashboard (#1151): it is edited like any other,
  // through its widgets list instead of a grid.
  const todayPage = isBuiltInView(layout.activeLayout?.view);

  // Persist visible widget IDs to localStorage for next load's prioritized fetching
  useEffect(() => {
    const ids = layout.activeWidgets
      .filter(w => w.visible !== false)
      .map(w => w.i);
    if (ids.length > 0) {
      localStorage.setItem(VISIBLE_WIDGETS_KEY, JSON.stringify(ids));
    }
  }, [layout.activeWidgets]);

  // Redirect to / if slug doesn't resolve to a layout (after layouts have loaded)
  useEffect(() => {
    if (slug && !data.layouts.loading && data.layouts.allLayouts.length > 0 && !layout.activeLayout) {
      router.replace('/');
    }
  }, [slug, data.layouts.loading, data.layouts.allLayouts.length, layout.activeLayout, router]);

  const isMobile = useIsMobile();
  // The wall's dock replaces the rail and top bar (#922, #924).
  const wallDock = !isMobile && !layout.isEditing;
  const { uiHidden, wallDockTucked } = useAutoHideUI();
  // The wall's dock is drawn over the page (#924), so nothing is kept clear
  // for it, unless this screen's Auto-hide navigation is off: then the dock
  // stays on screen and the dashboard keeps its room (#1232).
  const dockRoom = usePageDockRoomPx();
  const bottomOffset = wallDock && !wallDockTucked ? dockRoom : 0;

  // Grid control state shared between LayoutEditor toolbar and LayoutGridEditor
  const { allSizeNames } = useScreenSafeZones();

  // Tell the Screensaver a dashboard is here to show idle (calm mode, #691).
  // What the screen shows idle, and at night, is the screen's own day
  // (#1345), not this dashboard's, so a switch to another dashboard does not
  // change it. The phone layout has no calm idle state.
  useEffect(() => {
    setDashboardShown(!isMobile);
    return () => setDashboardShown(false);
  }, [isMobile]);
  const { day: screenDay } = useScreenDay();
  const calmIdle = useCalmIdle() && !layout.isEditing;

  // The widgets that stay drift while idle, so a screen that shows the same
  // board all night does not hold every edge on the same pixels (part 2).
  const { drift, outlines: ssOutlines } = useScreensaverMotion();
  const idleDrift = calmIdle && drift;
  // The canvas's toggles (#1348), In use | Idle and Day | Night: the state
  // the editor draws, all four of them, whatever the time.
  const preview: CanvasToggles | null = layout.isEditing
    ? { idle: layout.editTab === 'idle', night: layout.idleHalf === 'night' }
    : null;
  const shownBackground = layout.isEditing ? layout.editingBackground : backgroundOf(screenDay);
  // One function says what the screen shows (#1344): the veil, the dim and
  // the backdrop all go by the screen's rule, on the wall and on the canvas.
  const scene = usePreviewScene({ preview, calmIdle, background: shownBackground });
  const sceneNight = scene.night;
  // The preview starts at Day on every open, whatever the time (#1528).
  const { setIdleHalf } = layout;
  useResetOn(layout.isEditing, () => { if (layout.isEditing) setIdleHalf('day'); });
  // The darkness over the canvas: the wall's, over every look (#1348).
  const darkness = layout.isEditing ? canvasDarkness(scene) : null;
  // The canvas is a frame of the screen's own size, so this is the screen's.
  const viewport = useViewportSize();
  // Idle with the dashboard as its look, on the wall or on the canvas
  // (#1348): the widgets that do not stay fade.
  const fading = calmIdle || (layout.isEditing && scene.state !== 'active' && scene.look === 'dashboard');
  const fadedIds = useMemo(
    () => fading ? new Set(layout.activeWidgets.filter(w => !shownWhenIdle(w)).map(w => w.i)) : undefined,
    [fading, layout.activeWidgets],
  );

  // The screen shape the editor's guides are drawn for: the dashboard's.
  const screenGuideOrientation = layout.editingOrientation;

  const [enabledSizes] = useState<string[]>(allSizeNames);

  // Dashboard management callbacks for LayoutEditor
  // Only offered inside the layout editor, so the next dashboard opens in edit
  // mode too.
  const { pick: pickDashboard } = schedule;
  const handleSwitchDashboard = useCallback((targetSlug: string) => {
    pickDashboard(targetSlug);
    router.push(editLink(`/d/${targetSlug}`));
  }, [router, pickDashboard]);

  const handleCreateDashboard = useCallback(async (name: string, startFrom: 'blank' | 'template' | 'copy' | 'today') => {
    const { DEFAULT_TEMPLATE } = await import('@/lib/constants/layoutTemplates');
    let widgets: WidgetConfig[];
    if (startFrom === 'today') {
      widgets = TODAY_TEMPLATE.widgets;
    } else if (startFrom === 'copy' && layout.activeLayout) {
      widgets = layout.activeLayout.widgets;
    } else if (startFrom === 'template') {
      widgets = DEFAULT_TEMPLATE.widgets;
    } else {
      // Blank: single clock widget
      widgets = [{ i: 'clock', x: 16, y: 16, w: 16, h: 16, visible: true }];
    }
    try {
      const result = await data.layouts.saveLayout({
        name, widgets, isDefault: false, ...(startFrom === 'today' ? { view: 'today' as const } : {}),
      });
      const saved = result as { slug?: string };
      if (saved?.slug) {
        router.push(`/d/${saved.slug}`);
      }
    } catch (err) {
      console.error('Failed to create dashboard:', err);
    }
  }, [layout.activeLayout, data.layouts, router]);

  // A dashboard made from a switch's New dashboard... (#1349): blank, kept in
  // the editor so the switch can show it.
  const saveLayout = data.layouts.saveLayout;
  const handleNewDashboard = useCallback(async (name: string): Promise<string | null> => {
    try {
      const made = await saveLayout({ name, widgets: [{ i: 'clock', x: 16, y: 16, w: 16, h: 16, visible: true }], isDefault: false });
      return made?.id ?? null;
    } catch (err) {
      console.error('Failed to create dashboard:', err);
      return null;
    }
  }, [saveLayout]);

  const handleRenameDashboard = useCallback(async (newName: string) => {
    if (!layout.activeLayout) return;
    try {
      await data.layouts.saveLayout({
        id: layout.activeLayout.id,
        name: newName,
        widgets: layout.activeLayout.widgets,
      });
    } catch (err) {
      console.error('Failed to rename dashboard:', err);
    }
  }, [layout.activeLayout, data.layouts]);

  const handleDeleteDashboard = useCallback(async () => {
    if (!layout.activeLayout) return;
    try {
      await data.layouts.deleteLayout(layout.activeLayout.id);
      router.push('/');
    } catch (err) {
      console.error('Failed to delete dashboard:', err);
    }
  }, [layout.activeLayout, data.layouts, router]);

  const removeBirthday = useRemoveBirthday(confirmAction);
  // Tonight's times and crossed offsets for a day and night pair being edited.
  const idleCheck = useIdleSwitchCheck(layout.isEditing ? layout.editingBackground : null);
  // The editing bar sits at the foot of the screen (#1151), so the grid keeps
  // the top and leaves the bar its room at the bottom.
  const editorBarRoom = layout.isEditing ? 104 : 0;
  // One event sheet for the calendar widget and Today's arc (#836).
  // Count down to this points this dashboard's Countdown at the event (#1593).
  const eventSheet = useEventSheet(() => { void data.calendar.refresh(); }, {
    dashboardId: layout.activeLayout?.id,
    onSet: () => { void data.layouts.refresh(); },
  });
  // Everyday jobs without a PIN (#835).
  const pinFree = usePinFreeEveryday();
  const whoDidIt = useWhoDidIt();
  const widgetProps = buildWidgetProps(data, requireAuth, {
    setShowAddTask, setShowAddMessage, setShowAddChore, setShowAddShopping,
  }, weatherLocation, confirmAction, {
    onEditTask: setEditingTask,
    onEditChore: setEditingChore,
    onEditMeal: setEditingMeal,
    onRemoveBirthday: removeBirthday,
    onOpenEvent: eventSheet.open,
    onAddEvent: eventSheet.add,
    everyday: {
      pinFree,
      whoDidIt: async (chore) => {
        const m = await whoDidIt.ask(chore);
        if (!m) return null;
        const index = familyMembers.findIndex((x) => (x.id && x.id === m.id) || x.name === m.name);
        const member = familyMembers[index];
        return { index: member?.loginIndex ?? index };
      },
    },
  });
  // A ring on Glance's tasks line ticks the task, as the Tasks widget does (#1498).
  const tickTask = (taskId: string) =>
    (widgetProps.tasks?.onTaskToggle as ((id: string, completed: boolean) => void) | undefined)?.(taskId, true);

  const handleLogin = async () => {
    await requireAuth('Login', 'Select your profile');
  };

  const dashboardConstraints = useMemo(() => {
    const constraints: Record<string, { minW?: number; minH?: number }> = {};
    for (const [key, reg] of Object.entries(WIDGET_REGISTRY)) {
      constraints[key] = { minW: reg.minW, minH: reg.minH };
    }
    return constraints;
  }, []);

  // Renders a single widget at the given gridW/gridH. Used both inside the
  // dashboard grid (sized to the widget's saved cells) and inside the
  // magnify overlay (sized to the larger overlay viewport so the widget
  // re-renders in its non-compact form).
  const renderWidgetAt = useCallback((widgetId: string, gridW: number, gridH: number, settings?: Record<string, unknown>) => {
    const reg = WIDGET_REGISTRY[widgetId];
    if (!reg) {
      return <div style={{ background: '#330', color: '#ff0', padding: 8 }}>Unknown widget: {widgetId}</div>;
    }
    const Component = reg.component;
    // A widget's own settings from the layout (the countdown's date, #1231).
    const props = { ...widgetProps[widgetId] || {}, gridW, gridH, ...(settings ? { settings } : {}) };
    return (
      <WidgetBoundary name={widgetId}>
        <Suspense fallback={<div className="flex items-center justify-center h-full text-muted-foreground text-sm">Loading...</div>}>
          <Component {...props} />
        </Suspense>
      </WidgetBoundary>
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  // Used by the magnify overlay — pass big enough gridW/gridH that any
  // widget with a compact-mode threshold re-renders in expanded form.
  const renderMagnifiedWidget = useCallback(
    (widgetId: string) => renderWidgetAt(widgetId, 24, 20, layout.activeWidgets.find((w) => w.i === widgetId)?.settings),
    [renderWidgetAt, layout.activeWidgets],
  );

  const renderDashboardWidget = useCallback((w: WidgetConfig) => {
    const inner = renderWidgetAt(w.i, w.w, w.h, w.settings);
    // In edit mode, drag/select handlers own the widget chrome — don't
    // also fire a magnify on double-tap. Outside edit mode, wrap with a
    // double-click handler that pulls the magnify trigger from context.
    if (layout.isEditing) return inner;
    return <DashboardWidgetCell widgetId={w.i}>{inner}</DashboardWidgetCell>;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout.isEditing, renderWidgetAt]);

  const renderSsWidget = useCallback((w: WidgetConfig) => {
    // Use actual widgets with real data in the screensaver designer
    const reg = WIDGET_REGISTRY[w.i];
    if (!reg) {
      return renderScreensaverPreview(w);
    }
    const Component = reg.component;
    const props = { ...widgetProps[w.i] || {}, gridW: w.w, gridH: w.h, ...(w.settings ? { settings: w.settings } : {}) };
    return (
      <WidgetBoundary name={w.i}>
        <Suspense fallback={<div className="flex items-center justify-center h-full text-white/50 text-sm">Loading...</div>}>
          <div data-ss-preview-widget={w.i} className={SCREENSAVER_WIDGET_CLASS + screensaverOutlineClass(ssOutlines)}>
            <Component {...props} />
          </div>
        </Suspense>
      </WidgetBoundary>
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, ssOutlines]);

  /** Today's scene with `parts`: this dashboard's, or another's shown as it is saved. */
  const todayScene = (parts: WidgetConfig[], look: { idle: boolean; night: boolean; drift: boolean }) => (
    <TodayScene
      parts={parts}
      weather={data.weather.data ?? null}
      events={data.calendar.events}
      onOpenEvent={eventSheet.open}
      idle={look.idle}
      night={look.night}
      drift={look.drift}
      household={{
        chores: data.chores.chores as unknown as ChoreLike[],
        lists: data.shopping.lists as unknown as Array<{ id: string; name: string; items: Array<{ checked: boolean }> }>,
        birthdays: data.birthdays.birthdays,
        onTickChore: widgetProps.chores?.onChoreComplete as ((id: string) => void) | undefined,
        tasks: data.tasks.tasks as unknown as TaskLike[],
        onTickTask: tickTask,
        onAddShopping: widgetProps.shopping?.onAddClick as (() => void) | undefined,
      }}
      topOffset={uiHidden || wallDock || layout.isEditing ? 0 : 56}
      bottomOffset={bottomOffset}
    />
  );
  // The dashboard the canvas shows instead of this one, if any (#1294).
  const previewLayout = layout.isEditing && previewId && previewId !== layout.activeLayout?.id
    ? data.layouts.allLayouts.find((l) => l.id === previewId) ?? null
    : null;
  // The widget selected on the canvas, whose own settings show in the
  // Widgets panel (#1323). Let go whenever the canvas shows another layout:
  // the screensaver's, another dashboard's, or none.
  const [selectedWidgetId, setSelectedWidgetId] = useState<string | null>(null);
  useResetOn(
    !layout.isEditing ? 'off' : previewLayout ? `preview:${previewLayout.id}` : layout.editingScreensaver ? 'resting' : 'in use',
    () => setSelectedWidgetId(null),
  );
  // Stays / Fades on the canvas, on a dashboard that is its own idle screen.
  const idleToggles = layout.isEditing && layout.editTab === 'idle' && !isMobile;

  // Always this wrapper, styled or not, so a change of text size does not
  // remount the dashboard under it. While editing, the text size picked on
  // Look shows at once (#1350), before Done saves it.
  const zoomStyle = layout.isEditing ? zoomFor(layout.editingFontScale, schedule.pageScale) : schedule.zoomStyle;
  if (isMobile) {
    // Today reads as a phone Today (#928); a grid layout keeps its cards.
    const phoneToday = todayPage;
    return (
      <div style={zoomStyle}>
        <AppShell
          user={activeUser ? { id: activeUser.id, name: activeUser.name, avatarUrl: activeUser.avatarUrl, color: activeUser.color } : undefined}
          onLogout={activeUser ? clearActiveUser : undefined}
          onLogin={handleLogin}
          showWallpaper={phoneToday}
          cardTools={!phoneToday}
        >
          {phoneToday ? (
            <WidgetErrorBoundary>
              <PhoneToday
                parts={layout.activeWidgets}
                events={data.calendar.events}
                weather={data.weather.data ?? null}
                onOpenEvent={eventSheet.open}
                household={{
                  chores: data.chores.chores as unknown as ChoreLike[],
                  lists: data.shopping.lists as unknown as Array<{ id: string; name: string; items: Array<{ checked: boolean }> }>,
                  birthdays: data.birthdays.birthdays,
                  onTickChore: widgetProps.chores?.onChoreComplete as ((id: string) => void) | undefined,
                  tasks: data.tasks.tasks as unknown as TaskLike[],
                  onTickTask: tickTask,
                  onAddShopping: widgetProps.shopping?.onAddClick as (() => void) | undefined,
                }}
              />
              {eventSheet.element}
              {whoDidIt.element}
              {showAddShopping && (
                <AddShoppingItemModal open={showAddShopping} onOpenChange={setShowAddShopping} defaultListId={shoppingListId(layout.activeWidgets)}
                  onItemCreated={() => { data.shopping.refresh(); }} />
              )}
            </WidgetErrorBoundary>
          ) : (
            <MobileDashboard data={data} countdown={layout.activeWidgets.find((w) => w.i === 'countdown')?.settings} />
          )}
        </AppShell>
      </div>
    );
  }

  return (
    <div style={zoomStyle}>
      <AppShell
        user={activeUser ? { id: activeUser.id, name: activeUser.name, avatarUrl: activeUser.avatarUrl, color: activeUser.color } : undefined}
        onLogout={activeUser ? clearActiveUser : undefined}
        onLogin={handleLogin}
        showWallpaper
        // The editor keeps its own controls and the rail (#922).
        dock={layout.isEditing ? undefined : 'wall'}
        // On a canvas (#1265) the controls are beside the picture, which shows
        // the screen as it is when in use: no dock.
        hideNav={layout.isEditing && remote !== null}
        screenJobs={
          <ScreenJobs
            labelled
            onScreensaverClick={() => window.dispatchEvent(new Event('prism:screensaver'))}
            onEditClick={layout.isEditing || (activeUser && activeUser.role !== 'parent') ? undefined : layout.handleEditStart}
          />
        }
      >
        {!layout.isEditing && <PairScreenCard />}
        <DashboardLayout className={className}>
          {/* On the wall in landscape the dock's More has these (#922). */}
          {/* While editing, the editing bar at the foot is the only control (#1151). */}
          {!wallDock && !layout.isEditing && (
            <DashboardHeader
              onScreensaverClick={() => window.dispatchEvent(new Event('prism:screensaver'))}
              onEditClick={activeUser && activeUser.role !== 'parent' ? undefined : layout.handleEditStart}
            />
          )}

          {layout.isEditing && (
            <LayoutEditor
              widgets={layout.editingWidgets}
              onWidgetsChange={layout.setEditingWidgets}
              onSave={onEditorSave}
              onSaveAs={onEditorSaveAs}
              onReset={layout.handleReset}
              onCancel={onEditorCancel}
              layoutName={layout.activeLayout?.name}
              editTab={layout.editTab}
              onEditTabChange={layout.setEditTab}
              dashboardDirty={layout.dashboardDirty}
              idleDirty={layout.idleDirty}
              idleLayoutDirty={layout.idleLayoutDirty}
              screenDayDirty={layout.screenDayDirty}
              lookDirty={layout.lookDirty}
              fontScale={layout.editingFontScale}
              onFontScaleChange={layout.setEditingFontScale}
              onSaveDashboard={layout.handleSave}
              editingScreensaver={layout.editingScreensaver}
              screensaverWidgets={layout.ssLayout}
              onScreensaverSaveAs={layout.handleSsSaveAs}
              onScreensaverReset={layout.handleSsReset}
              onSelectScreensaverTemplate={layout.handleSelectSsTemplate}
              onSelectScreensaverPreset={layout.handleSelectSsPreset}
              idleBackground={layout.activeLayout ? layout.editingBackground : undefined}
              onIdleBackgroundChange={layout.setEditingBackground}
              idleHalf={layout.idleHalf}
              onIdleHalfChange={layout.setIdleHalf}
              idleCheck={idleCheck}
              screenPlan={screenPlan}
              onScreenPlanChange={changeScreenPlan}
              previewDashboardId={previewId}
              onPreviewDashboardChange={setPreviewId}
              screenId={screenId}
              deviceNamed={deviceNamed}
              onDeviceNamed={openNamedScreen}
              screenGuideOrientation={screenGuideOrientation}
              allDashboards={data.layouts.allLayouts.map(l => ({ id: l.id, name: l.name, slug: l.slug, isDefault: l.isDefault, view: l.view }))}
              currentDashboardId={layout.activeLayout?.id}
              onSwitchDashboard={handleSwitchDashboard}
              onCreateDashboard={handleCreateDashboard}
              onNewDashboard={handleNewDashboard}
              onRenameDashboard={handleRenameDashboard}
              onDeleteDashboard={handleDeleteDashboard}
              view={layout.activeLayout?.view}
              onResetBuiltIn={() => layout.setEditingWidgets(TODAY_TEMPLATE.widgets.map((w) => ({ ...w })))}
              selectedWidgetId={selectedWidgetId}
              onSelectedWidgetChange={setSelectedWidgetId}
              // As the grid being edited draws the selected widget.
              hideEmptyByDefault={layout.editingScreensaver || calmIdle}
              idleToggles={!layout.editingScreensaver && idleToggles}
              canvasCaption={canvasCaption({
                name: (previewLayout ?? layout.activeLayout)?.name ?? 'This dashboard',
                scene,
                width: viewport.width,
                height: viewport.height,
                glance: isBuiltInView((previewLayout ?? layout.activeLayout)?.view),
                saved: !!previewLayout,
              })}
            />
          )}

          {layout.editingScreensaver ? (
            // The photo frame over the photo the wall shows, or the night sky
            // (#1348), in the wall's ink.
            <div className="contents" style={{ '--ss-ink': idleInk(sceneNight) } as React.CSSProperties} data-canvas-photo-frame>
            <CanvasBackdrop look={canvasLook(scene.look, shufflePool(screenDay, sceneNight))} night={sceneNight} lat={scene.lat} lon={scene.lon} eclipse={scene.eclipse} />
            <LayoutGridEditor
              layout={layout.ssLayout}
              onLayoutChange={layout.handleSsLayoutChange}
              isEditable
              renderWidget={renderSsWidget}
              margin={4}
              headerOffset={16}
              bottomOffset={bottomOffset + editorBarRoom}
              minVisibleRows={8}
              theme={SCREENSAVER_THEME}
              previewFit="contain"
              hideEmptyByDefault
              gridHelperText="Drag widgets to reposition &bull; Scroll to see more"
              className="mx-4"
              screenGuideOrientation={screenGuideOrientation}
              enabledSizes={enabledSizes}
              selectedWidgetId={selectedWidgetId}
              onSelectedWidgetChange={setSelectedWidgetId}
            />
            </div>
          ) : previewLayout ? (
            // Another dashboard as it is saved, for a moment in its switch
            // (#1294): seen on the canvas, not edited. Open on its row edits it.
            <div className="contents" data-canvas-preview={previewLayout.id}>
              <WidgetErrorBoundary>
                {isBuiltInView(previewLayout.view) ? todayScene(previewLayout.widgets, { idle: false, night: false, drift: false }) : (
                  <LayoutGridEditor
                    key={`preview-${previewLayout.id}`}
                    layout={previewLayout.widgets}
                    onLayoutChange={() => {}}
                    isEditable={false}
                    renderWidget={renderDashboardWidget}
                    widgetConstraints={dashboardConstraints}
                    margin={8}
                    headerOffset={16}
                    bottomOffset={bottomOffset + editorBarRoom}
                    screenGuideOrientation={screenGuideOrientation}
                    enabledSizes={enabledSizes}
                  />
                )}
              </WidgetErrorBoundary>
            </div>
          ) : todayPage ? (
            // Today (#907): one scene over the photo instead of the grid. While
            // editing it stays the scene, so the Widgets sheet's changes show
            // on it as they are made (#1151).
            <WidgetErrorBoundary>
              {todayScene(layout.activeWidgets, {
                idle: scene.state !== 'active',
                night: sceneNight,
                drift: idleDrift,
              })}
            </WidgetErrorBoundary>
          ) : (
            <WidgetErrorBoundary>
              <WidgetExpandProvider renderMagnified={renderMagnifiedWidget}>
                <LayoutGridEditor
                  layout={layout.activeWidgets}
                  onLayoutChange={layout.isEditing ? layout.setEditingWidgets : () => {}}
                  isEditable={layout.isEditing}
                  renderWidget={renderDashboardWidget}
                  fadedIds={fadedIds}
                  idleClear={calmIdle}
                  hideEmptyByDefault={calmIdle}
                  drift={idleDrift}
                  morph
                  // Stays / Fades belongs to the Idle screen tab, on a dashboard that is its own idle screen.
                  idleToggles={idleToggles}
                  widgetConstraints={dashboardConstraints}
                  margin={8}
                  headerOffset={layout.isEditing ? 16 : uiHidden || wallDock ? 0 : 56}
                  bottomOffset={bottomOffset + editorBarRoom}
                  screenGuideOrientation={screenGuideOrientation}
                  enabledSizes={enabledSizes}
                  selectedWidgetId={selectedWidgetId}
                  onSelectedWidgetChange={setSelectedWidgetId}
                />
              </WidgetExpandProvider>
            </WidgetErrorBoundary>
          )}

          {/* The canvas's night (#1348): darker over every look, as the wall
              is, or the black of a screen set to go off (#1152). */}
          {darkness && (
            <div
              aria-hidden
              className="pointer-events-none fixed inset-0 z-150 bg-black"
              style={{ opacity: darkness.opacity }}
              data-preview-night={darkness.kind}
            />
          )}
          {eventSheet.element}
          {whoDidIt.element}
          {showAddTask && (
            <AddTaskModal open={showAddTask} onOpenChange={setShowAddTask}
              onTaskCreated={() => { data.tasks.refresh(); }} />
          )}
          {showAddMessage && (
            <AddMessageModal open={showAddMessage} onOpenChange={setShowAddMessage}
              currentUser={activeUser ? { id: activeUser.id, name: activeUser.name, color: activeUser.color, avatarUrl: activeUser.avatarUrl } : undefined}
              onMessageCreated={() => { data.messages.refresh(); }} />
          )}
          {showAddChore && (
            <AddChoreModal open={showAddChore} onOpenChange={setShowAddChore}
              onChoreCreated={() => { data.chores.refresh(); }} />
          )}
          {showAddShopping && (
            <AddShoppingItemModal open={showAddShopping} onOpenChange={setShowAddShopping} defaultListId={shoppingListId(layout.activeWidgets)}
              onItemCreated={() => { data.shopping.refresh(); }} />
          )}

          {editingChore && (
            <Suspense fallback={null}>
              <ChoreModal
                chore={editingChore}
                familyMembers={familyMembers}
                onClose={() => setEditingChore(null)}
                onSave={async (updated) => {
                  await saveEditedChore(editingChore.id, updated);
                }}
                onSaveCopy={async (copy) => { await saveNewChore(copy); setEditingChore(null); }}
              />
            </Suspense>
          )}

          {editingTask && (
            <Suspense fallback={null}>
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
                    if (!res.ok) throw new Error('Failed to update task');
                    data.tasks.refresh();
                  } catch (err) {
                    toast({ title: err instanceof Error ? err.message : 'Failed to update task', variant: 'destructive' });
                  } finally {
                    setEditingTask(null);
                  }
                }}
              />
            </Suspense>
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
                    if (!res.ok) throw new Error('Failed to update meal');
                    data.meals.refresh();
                  } catch (err) {
                    toast({ title: err instanceof Error ? err.message : 'Failed to update meal', variant: 'destructive' });
                  } finally {
                    setEditingMeal(null);
                  }
                }}
              />
            </Suspense>
          )}
        </DashboardLayout>
        <ConfirmDialog {...confirmDialogProps} />
      </AppShell>
    </div>
  );
}

/**
 * Wraps a widget body with a double-tap-to-magnify handler. Only rendered
 * in the interactive (non-edit-mode) dashboard path, so the screensaver
 * / away / babysitter render paths never get this behavior.
 *
 * The handler stops at the cell wrapper — it does NOT walk into internal
 * widget content. That means double-clicking an item inside a widget
 * (e.g. a shopping list row) still triggers the item's own click first,
 * and the magnify only fires when there's no inner click target.
 */
function DashboardWidgetCell({
  widgetId,
  children,
}: {
  widgetId: string;
  children: React.ReactNode;
}) {
  const { triggerExpand, expandedId } = useWidgetExpand();
  const handleDoubleClick = React.useCallback(
    () => triggerExpand(widgetId),
    [widgetId, triggerExpand],
  );
  // Hide the in-grid instance while its clone is the magnified modal —
  // avoids two copies of the same widget rendering simultaneously and
  // bleeding through the dimmed backdrop.
  const hidden = expandedId === widgetId;
  return (
    <div
      onDoubleClick={handleDoubleClick}
      className="h-full w-full"
      style={{ visibility: hidden ? 'hidden' : 'visible' }}
    >
      {children}
    </div>
  );
}
