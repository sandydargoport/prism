'use client';

import * as React from 'react';
import { useState, useMemo, useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import { WIDGET_COLORS } from './LayoutPreview';
import { WIDGET_REGISTRY, ALL_WIDGET_TYPES, SCREENSAVER_WIDGETS } from '@/components/widgets/widgetRegistry';
import type { WidgetConfig } from '@/lib/hooks/useLayouts';
import { useScreenRows } from '@/lib/hooks/useScreenSafeZones';
import { useEditingOnPhone } from '@/lib/hooks/useEditingOnPhone';
import { NudgePad } from './NudgePad';
import { nudgeBox, placeNewWidget, type Nudge } from './arrangement';
import { withSharedLook } from './widgetLook';

interface CoordinateEditorProps {
  widgets: WidgetConfig[];
  onWidgetsChange: (widgets: WidgetConfig[]) => void;
  mode: 'dashboard' | 'screensaver';
  onFocusedWidgetChange?: (widgetId: string | null) => void;
  /** The widget selected on the canvas or here (#1323): its row is marked, and a tap on a row selects it. */
  selectedWidgetId?: string | null;
  onSelectWidget?: (widgetId: string | null) => void;
  /** The screen's orientation, whose rows a new widget is placed inside (#1520). */
  orientation?: 'landscape' | 'portrait';
  /** On a phone, brings the selected widget's own settings, under the list, into view (#1536). */
  onShowSettings?: () => void;
}

export function CoordinateEditor({ widgets, onWidgetsChange, mode, onFocusedWidgetChange, selectedWidgetId = null, onSelectWidget, orientation = 'landscape', onShowSettings }: CoordinateEditorProps) {
  const rows = useScreenRows(orientation);
  const [focusedWidget, setFocusedWidget] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const addRef = useRef<HTMLDivElement>(null);
  // On a phone the picture is too small to drag on, so the selected widget's
  // row holds buttons that move and size it (#1536).
  const onPhone = useEditingOnPhone();
  const selectedRow = useRef<HTMLLIElement>(null);
  // Picked here, on the picture or just added, its buttons come into view
  // under the pinned picture.
  useEffect(() => {
    if (onPhone && selectedWidgetId) selectedRow.current?.scrollIntoView?.({ block: 'nearest' });
  }, [onPhone, selectedWidgetId]);
  // A move that makes or clears an overlap changes the lines above the list.
  // The page scrolls by as much, so the buttons stay under the finger.
  const rowTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    const was = rowTop.current;
    rowTop.current = null;
    const row = selectedRow.current;
    if (was === null || !row) return;
    row.ownerDocument.defaultView?.scrollBy(0, row.getBoundingClientRect().top - was);
  }, [widgets]);

  const handleFocusChange = useCallback((widgetId: string | null) => {
    setFocusedWidget(widgetId);
    onFocusedWidgetChange?.(widgetId);
  }, [onFocusedWidgetChange]);

  const allWidgetIds = mode === 'screensaver'
    ? SCREENSAVER_WIDGETS.map(w => w.id)
    : ALL_WIDGET_TYPES;

  // Split into visible and hidden, both sorted alphabetically by label so
  // the "Add widget" picker and the "currently visible" table follow the
  // same ordering. Previously `visibleIds` followed WIDGET_REGISTRY's
  // insertion order, which put newer widgets (Birthdays, Bus Tracker) at
  // arbitrary positions that didn't match the alpha-sorted hidden list.
  const byLabel = (a: string, b: string) => {
    const aLabel = WIDGET_REGISTRY[a]?.label || a;
    const bLabel = WIDGET_REGISTRY[b]?.label || b;
    return aLabel.localeCompare(bLabel);
  };

  const visibleIds = useMemo(() =>
    allWidgetIds
      .filter(id => {
        const w = widgets.find(w => w.i === id);
        return w && w.visible !== false;
      })
      .sort(byLabel),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [allWidgetIds, widgets]);

  const hiddenIds = useMemo(() =>
    allWidgetIds
      .filter(id => !visibleIds.includes(id))
      .sort(byLabel),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [allWidgetIds, visibleIds]);

  // Close add dropdown on outside click
  useEffect(() => {
    if (!addOpen) return;
    const handler = (e: MouseEvent) => {
      if (addRef.current && !addRef.current.contains(e.target as Node)) {
        setAddOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [addOpen]);

  // A new widget lands inside the screen, smaller when its own size has no
  // room, is selected so its settings open, and the list closes (#1520).
  // One shown again keeps its old place when that is still on the screen.
  const handleAddWidget = useCallback((widgetId: string) => {
    const reg = WIDGET_REGISTRY[widgetId];
    if (!reg) return;
    const others = widgets.filter((w) => w.i !== widgetId);
    const was = widgets.find(w => w.i === widgetId);
    const place = () => placeNewWidget(others, { w: reg.defaultW, h: reg.defaultH, minW: reg.minW, minH: reg.minH }, rows);
    if (was) {
      const box = was.y + was.h <= rows ? {} : place();
      onWidgetsChange(widgets.map(w => w.i === widgetId ? { ...w, ...box, visible: true } : w));
    } else {
      // A new widget takes the fill, outline and text the others all share (#1339).
      onWidgetsChange([...widgets, withSharedLook(widgets, { i: widgetId, ...place(), visible: true })]);
    }
    setAddOpen(false);
    onSelectWidget?.(widgetId);
  }, [widgets, onWidgetsChange, rows, onSelectWidget]);

  const handleRemoveWidget = useCallback((widgetId: string) => {
    onWidgetsChange(widgets.map(w =>
      w.i === widgetId ? { ...w, visible: false } : w
    ));
  }, [widgets, onWidgetsChange]);

  const handleUpdateWidget = useCallback((widgetId: string, field: 'x' | 'y' | 'w' | 'h', value: number) => {
    onWidgetsChange(widgets.map(w =>
      w.i === widgetId ? { ...w, [field]: value } : w
    ));
  }, [widgets, onWidgetsChange]);

  const nudged = (w: WidgetConfig, nudge: Nudge) => {
    const reg = WIDGET_REGISTRY[w.i];
    return nudgeBox(w, nudge, { rows, minW: reg?.minW, minH: reg?.minH });
  };
  const handleNudge = (w: WidgetConfig, nudge: Nudge) => {
    const box = nudged(w, nudge);
    if (!box) return;
    rowTop.current = selectedRow.current?.getBoundingClientRect().top ?? null;
    onWidgetsChange(widgets.map((x) => (x.i === w.i ? { ...x, ...box } : x)));
  };

  const shown = visibleIds
    .map((id) => widgets.find((w) => w.i === id))
    .filter((w): w is WidgetConfig => !!w && w.visible !== false);
  const labelOf = (id: string) => WIDGET_REGISTRY[id]?.label || id;

  return (
    <div className="space-y-2">
      {onPhone && shown.length > 0 && (
        <p className="m-0 text-body text-muted-foreground" data-nudge-hint>Tap a widget to move or size it.</p>
      )}
      <ul className={`m-0 list-none p-0 ${onPhone ? '' : 'space-y-1'}`}>
        {shown.map(widget => {
          const widgetId = widget.i;
          const color = WIDGET_COLORS[widgetId] || '#6B7280';
          const isFocused = focusedWidget === widgetId;
          const isSelected = selectedWidgetId === widgetId;
          const label = labelOf(widgetId);
          const pill = `${onPhone ? 'px-3 py-1 text-body' : 'text-xs px-1.5 py-0.5'} rounded transition-colors whitespace-nowrap text-white ${isSelected ? 'ring-2 ring-foreground ring-offset-1 ring-offset-card' : ''}`;
          const fill = { backgroundColor: color, border: `1px solid ${color}` };
          return (
            <li
              key={widgetId}
              ref={isSelected ? selectedRow : undefined}
              aria-selected={isSelected}
              className={`scroll-mb-4 scroll-mt-[calc(var(--canvas-pin,0px)+0.5rem)] rounded-md px-1 transition-colors ${onPhone ? '' : 'py-0.5'} ${
                isSelected ? 'bg-primary/15' : isFocused ? 'bg-primary/5' : ''
              }`}
              data-widget-row={widgetId}
            >
              <div className="flex items-center gap-1">
              {/* A tap on the name selects it, as on the canvas (#1323); its settings are below the list. */}
              <button
                type="button"
                onClick={() => onSelectWidget ? onSelectWidget(widgetId) : handleRemoveWidget(widgetId)}
                aria-pressed={onSelectWidget ? isSelected : undefined}
                // On a phone the pill is thinner than the 44px it is tapped in.
                className={`min-w-0 flex-1 text-left ${onPhone ? 'flex h-[44px] items-center' : pill}`}
                style={onPhone ? undefined : fill}
                title={onSelectWidget ? 'Tap to change its settings, below' : 'Click to hide'}
              >
                {onPhone ? <span className={`block w-full ${pill}`} style={fill} data-widget-pill>{label}</span> : label}
              </button>
              {onSelectWidget && (
                <button
                  type="button"
                  onClick={() => handleRemoveWidget(widgetId)}
                  // The glyph stays small; the target is 44px by touch, 28px with a mouse, as the settings below.
                  className="-my-2 flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-full text-xs text-muted-foreground hover:bg-muted hover:text-foreground pointer-fine:-my-1 pointer-fine:h-8 pointer-fine:w-8"
                  data-widget-hide
                  aria-label={`Hide ${label}`}
                  title="Hide it"
                >
                  ×
                </button>
              )}
              </div>
              {onPhone && isSelected && (
                <div className="flex flex-col gap-1 pb-1 pt-3">
                  <NudgePad name={label} can={(n) => nudged(widget, n) !== null} onNudge={(n) => handleNudge(widget, n)} />
                  {onShowSettings && (
                    <button type="button" onClick={onShowSettings} className="min-h-[44px] self-start px-1 text-body text-primary underline-offset-2 hover:underline" data-nudge-settings>
                      Fill, outline and text
                    </button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {/* Add widget: a full-size button; the list closes on a pick (#1520). */}
      {hiddenIds.length > 0 && (
        <div className="relative" ref={addRef}>
          <button
            type="button"
            onClick={() => setAddOpen(prev => !prev)}
            aria-expanded={addOpen}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full border border-border bg-muted px-4 text-body font-medium transition-colors hover:bg-accent pointer-fine:min-h-9 pointer-fine:text-caption"
            data-add-widget
          >
            + Add widget
          </button>
          {addOpen && (
            <div className="mt-1 max-h-[40vh] overflow-auto rounded-md border border-border py-1" data-add-widget-list>
              {hiddenIds.map(id => {
                const color = WIDGET_COLORS[id] || '#6B7280';
                return (
                  <button
                    type="button"
                    key={id}
                    onClick={() => { handleAddWidget(id); }}
                    className="flex min-h-[44px] w-full items-center gap-2 px-3 text-left text-body transition-colors hover:bg-accent pointer-fine:min-h-8 pointer-fine:text-caption"
                    data-add-widget-pick={id}
                  >
                    <span className="inline-block h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                    {labelOf(id)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Columns and rows by number, for whoever wants them (#1520). */}
      {shown.length > 0 && (
        <details className="text-caption" data-exact-position>
          <summary className="flex min-h-[44px] cursor-pointer items-center text-muted-foreground hover:text-foreground pointer-fine:min-h-8">Exact position</summary>
          <table className="text-xs w-full">
            <thead>
              <tr className="text-xs text-muted-foreground border-b border-border">
                <th className="text-left py-1 px-1">Widget</th>
                <th className="text-center py-1 px-0.5 w-11">X</th>
                <th className="text-center py-1 px-0.5 w-11">Y</th>
                <th className="text-center py-1 px-0.5 w-11">W</th>
                <th className="text-center py-1 px-0.5 w-11">H</th>
              </tr>
            </thead>
            <tbody>
              {shown.map(widget => {
                const widgetId = widget.i;
                const reg = WIDGET_REGISTRY[widgetId];
                const cell = (field: 'x' | 'y' | 'w' | 'h', min: number, max: number) => (
                  <td className="py-1 px-0.5">
                    <CoordInput
                      value={widget[field]}
                      min={min}
                      max={max}
                      onChange={v => handleUpdateWidget(widgetId, field, v)}
                      onFocus={() => handleFocusChange(widgetId)}
                      onBlur={() => handleFocusChange(null)}
                    />
                  </td>
                );
                return (
                  <tr key={widgetId} className="border-b border-border/50" data-position-row={widgetId}>
                    <td className="py-1 px-1 whitespace-nowrap">{labelOf(widgetId)}</td>
                    {cell('x', 0, 47)}
                    {cell('y', 0, 119)}
                    {cell('w', reg?.minW ?? 1, 48)}
                    {cell('h', reg?.minH ?? 1, 120)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </details>
      )}
    </div>
  );
}

function CoordInput({
  value,
  min,
  max,
  onChange,
  onFocus,
  onBlur,
}: {
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
  onFocus: () => void;
  onBlur: () => void;
}) {
  return (
    <input
      type="number"
      value={value}
      min={min}
      max={max}
      onChange={e => {
        const v = parseInt(e.target.value, 10);
        if (!isNaN(v)) onChange(Math.max(min, Math.min(max, v)));
      }}
      onFocus={onFocus}
      onBlur={onBlur}
      // No spin arrows: they took most of a box this narrow and hid the number
      // (#1265). The arrow keys still step it.
      className="w-full text-center text-xs px-1 py-0.5 rounded border transition-colors bg-muted border-border text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      data-coordinate-input
    />
  );
}
