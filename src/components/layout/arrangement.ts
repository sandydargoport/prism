/**
 * Rules for arranging widgets on the canvas (#1520): where a new widget
 * lands, which widgets sit on each other, and which run past the bottom of
 * the screen. Pure, so the panel, the canvas and Done agree.
 */
import { findNextFreeSlot, GRID_COLS, type PlaceableWidget } from '@/lib/utils/widgetPlacement';

export interface Box { x: number; y: number; w: number; h: number }
type Arranged = PlaceableWidget & { i: string };

/** The size a widget is tried at when its own does not fit the screen. */
const SMALL = { w: 8, h: 6 };

/**
 * Where a new widget goes: inside the screen's `rows`, at its own size when
 * a free place fits it, else smaller, else at the top left over the others
 * (the overlap is then shown). Never below the screen, where it was out of
 * sight and Done shrank everything to fit it in.
 */
export function placeNewWidget(
  existing: PlaceableWidget[],
  size: { w: number; h: number; minW?: number; minH?: number },
  rows: number,
  cols: number = GRID_COLS,
): Box {
  const small = {
    w: Math.min(size.w, Math.max(size.minW ?? 1, SMALL.w)),
    h: Math.min(size.h, Math.max(size.minH ?? 1, SMALL.h)),
  };
  for (const { w, h } of [size, small]) {
    if (h > rows || w > cols) continue;
    const at = findNextFreeSlot(existing, w, h, cols);
    if (at.y + h <= rows) return { ...at, w, h };
  }
  return { x: 0, y: 0, w: small.w, h: Math.min(small.h, rows) };
}

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Each pair of shown widgets that cover the same cells, in layout order. */
export function overlappingPairs(widgets: Arranged[]): [string, string][] {
  const shown = widgets.filter((w) => w.visible !== false);
  const pairs: [string, string][] = [];
  shown.forEach((a, n) => shown.slice(n + 1).forEach((b) => { if (overlap(a, b)) pairs.push([a.i, b.i]); }));
  return pairs;
}

/** Every widget in one of those pairs. */
export function overlappingIds(widgets: Arranged[]): Set<string> {
  return new Set(overlappingPairs(widgets).flat());
}

/** "Clock overlaps Chores", one pair a sentence; null when none do. */
export function overlapLine(widgets: Arranged[], label: (id: string) => string): string | null {
  const pairs = overlappingPairs(widgets);
  if (pairs.length === 0) return null;
  return pairs.map(([a, b]) => `${label(a)} overlaps ${label(b)}.`).join(' ');
}

/** The shown widgets that reach below the screen's `rows`. */
export function pastBottom(widgets: Arranged[], rows: number): string[] {
  return widgets.filter((w) => w.visible !== false && w.y + w.h > rows).map((w) => w.i);
}
