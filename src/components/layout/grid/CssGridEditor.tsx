'use client';

import { createElement, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { toast } from '@/components/ui/use-toast';
import { ToastAction, type ToastActionElement } from '@/components/ui/toast';
import { editorKeyAction, isTypingTarget } from './editorKeys';
import { useLatestRef } from '@/lib/hooks/useLatestRef';
import {
  DndContext,
  useDraggable,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
  type Modifier,
} from '@dnd-kit/core';
import { EyeOff, Moon } from 'lucide-react';
import { WidgetBgOverrideProvider, WidgetEmptyReportContext } from '@/components/widgets/WidgetContainer';
import { shownWhenIdle } from '@/components/screensaver/calmMode';
import { designRows, getWidgetCell, getWidgetContentStyle } from './gridWidgetStyles';
import type { EditorTheme } from './gridEditorTypes';
import { useEmptyWidgets } from './useEmptyWidgets';
import { canHideWhenEmpty, hidesWhenEmpty } from './hideWhenEmpty';
import type { WidgetConfig } from '@/lib/hooks/useLayouts';
import { overlappingIds } from '../arrangement';
import { useEditingOnPhone } from '@/lib/hooks/useEditingOnPhone';

type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'se' | 'sw';

type EditMode = 'move' | 'resize';

/** On <html> while a widget is dragged or resized; globals.css drops the card blur. */
export const EDITOR_MOVING_CLASS = 'editor-moving';

export interface CssGridEditorProps {
  layout: WidgetConfig[];
  onLayoutChange: (layout: WidgetConfig[]) => void;
  renderWidget: (widget: WidgetConfig) => React.ReactNode;
  widgetConstraints?: Record<string, { minW?: number; minH?: number }>;
  cellSize: number;
  margin: number;
  containerPadding: number;
  cols: number;
  totalRows: number;
  totalCols: number;
  selectedWidget: string | null;
  onSelectWidget: (id: string | null) => void;
  theme: EditorTheme;
  /**
   * Calm dashboards (#691): put a Stays / Fades switch on each widget, so what
   * the idle screen keeps is set where the widgets are.
   */
  idleToggles?: boolean;
  /** See CssGridDisplayProps: whether an unset widget hides when empty. */
  hideEmptyByDefault?: boolean;
  /**
   * The widgets that fade on the idle screen, drawn faint while the canvas
   * shows it idle (#1348); faint rather than gone, so each can still be
   * picked and set to stay.
   */
  fadedIds?: ReadonlySet<string>;
  /** See CssGridDisplayProps: glass cards that stay drop their glass, while the canvas shows it idle. */
  idleClear?: boolean;
  /** The rows of the frame the design is fitted to, when it is (the photo frame's). */
  frameRows?: number;
}

/** Set for the rest of this task, so the click a drop ends with is not a tap. */
function markJustDragged(flag: { current: boolean }) {
  flag.current = true;
  setTimeout(() => { flag.current = false; }, 0);
}

/** How much of a fading widget the canvas still draws, idle (#1348). */
export const CANVAS_FADED_OPACITY = 0.12;

export function CssGridEditor({
  layout,
  onLayoutChange,
  renderWidget,
  widgetConstraints,
  cellSize,
  margin,
  containerPadding,
  cols,
  totalRows,
  totalCols,
  selectedWidget,
  onSelectWidget,
  theme,
  idleToggles = false,
  hideEmptyByDefault = false,
  fadedIds,
  idleClear = false,
  frameRows,
}: CssGridEditorProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  // On a phone the picture is a preview (#1536): a tap picks a widget, and
  // the buttons in the list move and size it.
  const previewOnly = useEditingOnPhone();
  const { emptyIds, reporterFor } = useEmptyWidgets();
  const [editMode, setEditMode] = useState<EditMode>('move');
  const [resizePreview, setResizePreview] = useState<{
    widgetId: string;
    x: number; y: number; w: number; h: number;
  } | null>(null);

  // Read by the drag and resize handlers, which outlive the render they start in.
  const layoutRef = useLatestRef(layout);

  // No card blur while something moves (#1265, see .editor-moving in globals.css).
  const moving = activeId !== null || resizePreview !== null;
  useEffect(() => {
    if (!moving) return;
    const root = document.documentElement;
    root.classList.add(EDITOR_MOVING_CLASS);
    return () => root.classList.remove(EDITOR_MOVING_CLASS);
  }, [moving]);

  const step = cellSize + margin;

  // Custom grid snap modifier — snaps drag overlay to grid cells
  const gridSnapModifier: Modifier = useCallback(({ transform }) => ({
    ...transform,
    x: Math.round(transform.x / step) * step,
    y: Math.round(transform.y / step) * step,
  }), [step]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 500, tolerance: 5 } }),
  );

  // Keys (#987): Delete removes the selected widget (with Undo); arrows move
  // it, or resize it in resize mode. Never while typing in a field.
  useEffect(() => {
    if (!selectedWidget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || isTypingTarget(e.target)) return;
      const before = layoutRef.current;
      const result = editorKeyAction(before, selectedWidget, editMode, e.key, totalCols, widgetConstraints?.[selectedWidget]);
      if (!result) {
        if (e.key.startsWith('Arrow')) e.preventDefault();
        return;
      }
      e.preventDefault();
      onLayoutChange(result.layout);
      if (result.kind === 'remove') {
        const id = selectedWidget;
        const was = before.find((w) => w.i === id)!;
        onSelectWidget(null);
        setEditMode('move');
        toast({
          title: 'Widget removed.',
          action: createElement(ToastAction, {
            altText: 'Undo',
            onClick: () => onLayoutChange(layoutRef.current.map((w) => (w.i === id ? was : w))),
          }, 'Undo') as unknown as ToastActionElement,
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedWidget, editMode, totalCols, widgetConstraints, onLayoutChange, onSelectWidget, layoutRef]);

  // Cycle: unselected → move → resize → deselect
  const handleWidgetClick = useCallback((id: string) => {
    if (justDragged.current) return;
    if (selectedWidget !== id) {
      onSelectWidget(id);
      setEditMode('move');
    } else if (previewOnly) {
      return;
    } else if (editMode === 'move') {
      setEditMode('resize');
    } else {
      onSelectWidget(null);
      setEditMode('move');
    }
  }, [selectedWidget, editMode, onSelectWidget, previewOnly]);

  // Reset mode when widget is deselected externally
  const handleDeselect = useCallback(() => {
    onSelectWidget(null);
    setEditMode('move');
  }, [onSelectWidget]);

  const visibleWidgets = useMemo(
    () => layout.filter(w => w.visible !== false),
    [layout],
  );
  // Widgets on top of one another are tinted, so neither is lost (#1520).
  const overlapping = useMemo(() => overlappingIds(layout), [layout]);

  // The selected widget is brought into view, picked here or in the list (#1520).
  useEffect(() => {
    if (!selectedWidget) return;
    document.querySelector(`[data-editor-widget="${selectedWidget}"]`)
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [selectedWidget]);

  // The click a drag ends with must not count as a tap on the widget.
  const justDragged = useRef(false);

  // The first drag picks the widget up, selected or not (#1520).
  const handleDragStart = useCallback((event: DragStartEvent) => {
    const id = event.active.id as string;
    setActiveId(id);
    if (selectedWidget !== id) {
      onSelectWidget(id);
      setEditMode('move');
    }
  }, [selectedWidget, onSelectWidget]);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, delta } = event;
    setActiveId(null);
    markJustDragged(justDragged);

    const deltaCol = Math.round(delta.x / step);
    const deltaRow = Math.round(delta.y / step);
    if (deltaCol === 0 && deltaRow === 0) return;

    const widgetId = active.id as string;
    const updated = layoutRef.current.map(w => {
      if (w.i === widgetId) {
        return { ...w, x: Math.max(0, w.x + deltaCol), y: Math.max(0, w.y + deltaRow) };
      }
      return w;
    });
    onLayoutChange(updated);
  }, [step, onLayoutChange, layoutRef]);

  const handleDragCancel = useCallback(() => {
    setActiveId(null);
  }, []);

  // Stores the choice on the widget even when it matches the default, so a
  // later change to the defaults leaves a widget someone set alone.
  const handleToggleIdle = useCallback((id: string) => {
    onLayoutChange(layoutRef.current.map(w => w.i === id ? { ...w, showWhenIdle: !shownWhenIdle(w) } : w));
  }, [onLayoutChange, layoutRef]);

  // Resize via pointer events on handles
  const handleResizeStart = useCallback((widgetId: string, edge: ResizeEdge, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const widget = layoutRef.current.find(w => w.i === widgetId);
    if (!widget) return;

    const orig = { x: widget.x, y: widget.y, w: widget.w, h: widget.h };
    const startX = e.clientX;
    const startY = e.clientY;
    const currentStep = step;

    setResizePreview({ widgetId, ...orig });

    const onMove = (ev: PointerEvent) => {
      const dCol = Math.round((ev.clientX - startX) / currentStep);
      const dRow = Math.round((ev.clientY - startY) / currentStep);

      const constraints = widgetConstraints?.[widgetId];
      const minW = constraints?.minW ?? 1;
      const minH = constraints?.minH ?? 1;

      let { x, y, w, h } = orig;

      if (edge.includes('e')) w = Math.max(minW, orig.w + dCol);
      if (edge.includes('s')) h = Math.max(minH, orig.h + dRow);
      if (edge.includes('w')) {
        const newX = Math.max(0, orig.x + dCol);
        x = Math.min(newX, orig.x + orig.w - minW);
        w = orig.x + orig.w - x;
      }
      if (edge.includes('n')) {
        const newY = Math.max(0, orig.y + dRow);
        y = Math.min(newY, orig.y + orig.h - minH);
        h = orig.y + orig.h - y;
      }

      setResizePreview({ widgetId, x, y, w, h });
    };

    const onUp = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);

      setResizePreview(prev => {
        if (!prev) return null;
        const updated = layoutRef.current.map(w => {
          if (w.i === widgetId) {
            return { ...w, x: prev.x, y: prev.y, w: prev.w, h: prev.h };
          }
          return w;
        });
        onLayoutChange(updated);
        return null;
      });
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
  }, [widgetConstraints, onLayoutChange, layoutRef, step]);

  // Get widget position — may be overridden during resize
  const getWidgetPos = useCallback((w: WidgetConfig) => {
    if (resizePreview?.widgetId === w.i) {
      return { x: resizePreview.x, y: resizePreview.y, w: resizePreview.w, h: resizePreview.h };
    }
    return { x: w.x, y: w.y, w: w.w, h: w.h };
  }, [resizePreview]);

  // Each widget as the screen draws it: its corner is one of the design's own.
  const rows = designRows(visibleWidgets, frameRows);
  const cellOf = (w: WidgetConfig) => getWidgetCell(w, {
    cols, rows, clear: idleClear && w.backgroundColor === 'glass' && !fadedIds?.has(w.i),
  });

  const activeWidget = activeId ? visibleWidgets.find(w => w.i === activeId) : null;

  return (
    <DndContext
      sensors={sensors}
      modifiers={[gridSnapModifier]}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${totalCols}, ${cellSize}px)`,
          gridAutoRows: `${cellSize}px`,
          gap: `${margin}px`,
          padding: `${containerPadding}px`,
          position: 'relative',
          zIndex: 10,
        }}
        onClick={handleDeselect}
      >
        {visibleWidgets.map(w => (
          <DraggableWidget
            key={w.i}
            widget={w}
            look={cellOf(w)}
            pos={getWidgetPos(w)}
            isSelected={selectedWidget === w.i}
            isDragging={activeId === w.i}
            editMode={selectedWidget === w.i && !previewOnly ? editMode : 'move'}
            previewOnly={previewOnly}
            onSelect={handleWidgetClick}
            overlaps={overlapping.has(w.i)}
            onResizeStart={handleResizeStart}
            renderWidget={renderWidget}
            theme={theme}
            onToggleIdle={idleToggles && !previewOnly ? handleToggleIdle : undefined}
            faded={fadedIds?.has(w.i) ?? false}
            reportEmpty={reporterFor(w.i)}
            emptyHidden={!emptyIds.has(w.i) ? null
              : hidesWhenEmpty(w, hideEmptyByDefault) ? 'always'
              // A calm dashboard's idle screen hides an unset widget.
              : idleToggles && w.hideWhenEmpty === undefined && canHideWhenEmpty(w.i) ? 'idle'
              : null}
          />
        ))}
      </div>

      <DragOverlay dropAnimation={null}>
        {activeWidget ? (
          <DragOverlayContent
            widget={activeWidget}
            look={cellOf(activeWidget)}
            cellSize={cellSize}
            margin={margin}
            renderWidget={renderWidget}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

// Drag overlay — follows pointer with grid snapping
function DragOverlayContent({
  widget,
  look,
  cellSize,
  margin,
  renderWidget,
}: {
  widget: WidgetConfig;
  look: ReturnType<typeof getWidgetCell>;
  cellSize: number;
  margin: number;
  renderWidget: (widget: WidgetConfig) => React.ReactNode;
}) {
  const contentStyle = getWidgetContentStyle(widget);

  return (
    <div
      style={{
        width: widget.w * cellSize + (widget.w - 1) * margin,
        height: widget.h * cellSize + (widget.h - 1) * margin,
        opacity: 0.85,
      }}
      className="rounded-lg border-2 border-primary shadow-lg"
    >
      <WidgetBgOverrideProvider value={{ hasCustomBg: !!widget.backgroundColor, textColor: widget.textColor, textOpacity: widget.textOpacity, gridLineOpacity: widget.gridLineOpacity, cellBackgroundColor: widget.cellBackgroundColor, cellBackgroundOpacity: widget.cellBackgroundOpacity }}>
        <div className={`h-full w-full ${look.className}`} style={{ pointerEvents: 'none', ...look.style }} {...look.data}>
          <div className="h-full w-full overflow-hidden" style={contentStyle}>
            {renderWidget(widget)}
          </div>
        </div>
      </WidgetBgOverrideProvider>
    </div>
  );
}

// Individual draggable widget cell
interface DraggableWidgetProps {
  widget: WidgetConfig;
  look: ReturnType<typeof getWidgetCell>;
  pos: { x: number; y: number; w: number; h: number };
  isSelected: boolean;
  isDragging: boolean;
  editMode: EditMode;
  onSelect: (id: string) => void;
  onResizeStart: (widgetId: string, edge: ResizeEdge, e: React.PointerEvent) => void;
  renderWidget: (widget: WidgetConfig) => React.ReactNode;
  theme: EditorTheme;
  onToggleIdle?: (id: string) => void;
  /** Fades on the idle screen, which the canvas shows. */
  faded?: boolean;
  reportEmpty: (empty: boolean) => void;
  /** Empty now and so hidden on the live screen, always or only when idle. */
  emptyHidden: 'always' | 'idle' | null;
  /** Covers another widget, or is covered (#1520). */
  overlaps?: boolean;
  /** Drawn on a phone, too small to drag or resize (#1536). */
  previewOnly?: boolean;
}

function DraggableWidget({
  widget,
  look,
  pos,
  isSelected,
  isDragging,
  editMode,
  onSelect,
  onResizeStart,
  renderWidget,
  theme,
  onToggleIdle,
  faded = false,
  reportEmpty,
  emptyHidden,
  overlaps = false,
  previewOnly = false,
}: DraggableWidgetProps) {
  const inMoveMode = isSelected && editMode === 'move';
  const inResizeMode = isSelected && editMode === 'resize';

  // Drags in move mode, and unselected too, so the first drag moves it (#1520).
  const draggable = !inResizeMode && !previewOnly;
  const { attributes, listeners, setNodeRef } = useDraggable({
    id: widget.i,
    disabled: !draggable,
  });

  const contentStyle = getWidgetContentStyle(widget);
  const hasCustomBg = !!widget.backgroundColor;

  // Ring color: blue for move, orange for resize
  const ringClass = isSelected
    ? inResizeMode
      ? 'ring-2 ring-warning ring-offset-2 z-100'
      : 'ring-2 ring-blue-500 ring-offset-2 z-100'
    : 'touch-manipulation';

  return (
    <div
      ref={setNodeRef}
      data-editor-widget={widget.i}
      className={`group relative ${!draggable ? '' : 'cursor-grab active:cursor-grabbing'} ${ringClass} ${isDragging ? 'opacity-30' : ''}`}
      style={{
        gridColumn: `${pos.x + 1} / span ${pos.w}`,
        gridRow: `${pos.y + 1} / span ${pos.h}`,
        // In move mode: disable browser scrolling so dnd-kit handles drag.
        // In resize mode: disable scrolling on handles (set per-handle below).
        // Unselected: keep touch-manipulation for normal scrolling.
        ...(inMoveMode && draggable ? { touchAction: 'none' } : {}),
        borderRadius: look.style?.borderRadius,
      }}
      onClick={(e) => { e.stopPropagation(); onSelect(widget.i); }}
      {...(draggable ? listeners : {})}
      {...(draggable ? attributes : {})}
      data-editor-overlap={overlaps || undefined}
    >
      {/* On top of another widget: tinted, until it is moved off (#1520). */}
      {overlaps && !isDragging && (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-10 rounded-lg bg-destructive/25 ring-2 ring-inset ring-destructive" data-editor-overlap-tint />
      )}
      {/* Border overlay: dashed for move, solid for resize (accessible: pattern + color).
          An unselected widget has none until it is pointed at or focused (#1338). */}
      <div data-editor-frame className={`absolute inset-0 z-10 border-2 ${
        isSelected
          ? inResizeMode ? 'border-solid border-warning' : 'border-dashed border-blue-500'
          : `border-none ${theme.borderDash}`
      } rounded-lg pointer-events-none`} />

      {/* Widget content — interactivity disabled in edit mode so a stray
          click on an internal link (e.g. the Travel widget's "Open the map →")
          can't navigate away mid-edit and discard unsaved layout changes.
          The outer wrapper still receives drag/select events because clicks
          bubble through pointer-events:none and the wrapper has its own
          onClick + dnd-kit listeners. */}
      <WidgetBgOverrideProvider value={{ hasCustomBg, textColor: widget.textColor, textOpacity: widget.textOpacity, gridLineOpacity: widget.gridLineOpacity, cellBackgroundColor: widget.cellBackgroundColor, cellBackgroundOpacity: widget.cellBackgroundOpacity }}>
        <WidgetEmptyReportContext.Provider value={reportEmpty}>
          {/* The same cell the screen draws, inside the editor's own frame and
              labels, which the rules for a cell over a photo would clear. */}
          <div
            className={`h-full w-full ${look.className} transition-opacity duration-300 ${emptyHidden && !faded ? 'opacity-50' : ''}`}
            style={{ pointerEvents: 'none', ...look.style, ...(faded ? { opacity: CANVAS_FADED_OPACITY } : {}) }}
            {...look.data}
            data-faded={faded || undefined}
            data-editor-content
          >
            <div className="h-full w-full overflow-hidden" style={contentStyle}>
              {renderWidget(widget)}
            </div>
          </div>
        </WidgetEmptyReportContext.Provider>
      </WidgetBgOverrideProvider>

      {/* Edit mode always shows the widget, so say when the live screen does
          not (#738). Top edge at the left; the idle switch is at the right. */}
      {emptyHidden && !isDragging && (
        <div data-empty-marker className="absolute -top-2.5 left-3 z-30 flex items-center gap-1 rounded-full bg-neutral-600 px-2 py-0.5 text-2xs leading-4 font-medium text-white shadow-xs pointer-events-none">
          <EyeOff className="h-3.5 w-3.5" aria-hidden />
          {emptyHidden === 'idle' ? 'Empty: hidden when idle' : 'Empty: hidden'}
        </div>
      )}

      {/* Mode label — visible when selected */}
      {isSelected && !isDragging && !previewOnly && (
        <div className={`absolute top-1 left-1/2 -translate-x-1/2 z-10 text-white rounded-full px-2 py-0.5 flex items-center gap-1 pointer-events-none text-3xs font-medium shadow-xs ${
          inResizeMode ? 'bg-warning/90' : 'bg-blue-500/90'
        }`}>
          {inResizeMode ? (
            <>
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="15 3 21 3 21 9" /><polyline points="9 21 3 21 3 15" /><line x1="21" y1="3" x2="14" y2="10" /><line x1="3" y1="21" x2="10" y2="14" />
              </svg>
              Resize
            </>
          ) : (
            <>
              <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="5 9 2 12 5 15" /><polyline points="9 5 12 2 15 5" /><polyline points="15 19 12 22 9 19" /><polyline points="19 9 22 12 19 15" /><line x1="2" y1="12" x2="22" y2="12" /><line x1="12" y1="2" x2="12" y2="22" />
              </svg>
              Move
            </>
          )}
        </div>
      )}

      {/* Hint: tap again to switch mode */}
      {isSelected && !isDragging && !previewOnly && (
        <div className="absolute bottom-1 left-1/2 -translate-x-1/2 z-10 bg-black/60 text-white rounded-full px-2 py-0.5 pointer-events-none text-4xs shadow-xs whitespace-nowrap">
          Tap to {inResizeMode ? 'deselect' : 'resize'}
        </div>
      )}

      {/* Idle switch, on the top edge at the right. Off in resize mode, where that corner is a handle. */}
      {onToggleIdle && !inResizeMode && !isDragging && (
        <IdleToggle stays={shownWhenIdle(widget)} onToggle={() => onToggleIdle(widget.i)} />
      )}

      {/* Resize handles — only visible in resize mode, much larger for touch */}
      {inResizeMode && (
        <ResizeHandles widgetId={widget.i} onResizeStart={onResizeStart} />
      )}
    </div>
  );
}

// Whether a widget stays on the calm idle screen. Its own button, so a tap
// changes only this and does not select, drag or resize the widget.
function IdleToggle({ stays, onToggle }: { stays: boolean; onToggle: () => void }) {
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();
  return (
    <button
      type="button"
      data-idle-toggle
      aria-pressed={stays}
      title={stays ? 'Stays on screen when idle. Tap to fade it.' : 'Fades out when idle. Tap to keep it.'}
      className={`absolute -top-2.5 right-3 z-30 flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs leading-4 font-medium shadow-xs touch-manipulation ${
        stays ? 'bg-primary text-primary-foreground' : 'bg-neutral-600 text-white'
      }`}
      onClick={(e) => { e.stopPropagation(); onToggle(); }}
      onPointerDown={stop}
      onMouseDown={stop}
      onTouchStart={stop}
    >
      <Moon className={`h-3.5 w-3.5 ${stays ? 'fill-current' : ''}`} aria-hidden />
      {stays ? 'Stays' : 'Fades'}
      <span className="sr-only"> when idle</span>
    </button>
  );
}

// Resize handle hit areas + visual indicators
// Handles are only shown in resize mode, so they can be large for touch
const EDGES: ResizeEdge[] = ['n', 's', 'e', 'w', 'ne', 'se', 'sw'];
const HIT = 28; // hit area size — large for touch (px)
const CORNER_HIT = 48; // corner hit area (px) — meets Apple 44px minimum

const EDGE_HIT_STYLES: Record<ResizeEdge, React.CSSProperties> = {
  n:  { top: -HIT / 2, left: CORNER_HIT / 2, right: CORNER_HIT / 2, height: HIT, cursor: 'ns-resize' },
  s:  { bottom: -HIT / 2, left: CORNER_HIT / 2, right: CORNER_HIT / 2, height: HIT, cursor: 'ns-resize' },
  e:  { right: -HIT / 2, top: CORNER_HIT / 2, bottom: CORNER_HIT / 2, width: HIT, cursor: 'ew-resize' },
  w:  { left: -HIT / 2, top: CORNER_HIT / 2, bottom: CORNER_HIT / 2, width: HIT, cursor: 'ew-resize' },
  ne: { top: -CORNER_HIT / 2, right: -CORNER_HIT / 2, width: CORNER_HIT, height: CORNER_HIT, cursor: 'nesw-resize' },
  se: { bottom: -CORNER_HIT / 2, right: -CORNER_HIT / 2, width: CORNER_HIT, height: CORNER_HIT, cursor: 'nwse-resize' },
  sw: { bottom: -CORNER_HIT / 2, left: -CORNER_HIT / 2, width: CORNER_HIT, height: CORNER_HIT, cursor: 'nesw-resize' },
};

function ResizeHandles({ widgetId, onResizeStart }: {
  widgetId: string;
  onResizeStart: (widgetId: string, edge: ResizeEdge, e: React.PointerEvent) => void;
}) {
  return (
    <>
      {EDGES.map(edge => (
        <div
          key={edge}
          className="absolute z-20"
          style={{ ...EDGE_HIT_STYLES[edge], touchAction: 'none' }}
          onPointerDown={(e) => onResizeStart(widgetId, edge, e)}
        >
          {/* Visual dot for corners — large and visible */}
          {edge.length === 2 && (
            <div
              className="absolute bg-warning rounded-full shadow-md border-2 border-white"
              style={{
                width: 18,
                height: 18,
                top: '50%',
                left: '50%',
                transform: 'translate(-50%, -50%)',
              }}
            />
          )}
          {/* Visual bar for edges — thick and visible */}
          {edge.length === 1 && (
            <div
              className="absolute bg-warning/70 rounded-full"
              style={{
                ...(edge === 'n' || edge === 's'
                  ? { width: 56, height: 6, top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
                  : { width: 6, height: 56, top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }),
              }}
            />
          )}
        </div>
      ))}
    </>
  );
}
