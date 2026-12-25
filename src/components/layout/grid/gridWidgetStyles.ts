import type { CSSProperties } from 'react';
import { hexToRgba, isLightColor } from '@/lib/utils/color';
import type { WidgetConfig } from '@/lib/hooks/useLayouts';
import { widgetZoomVars } from '@/lib/utils/zoomVars';
import { tileAlign, type AlignSetting } from '@/lib/layout/tileAlign';

/**
 * Compute inline CSSProperties for a widget's background, outline, and text
 * color. Used by both CssGridDisplay and the editor.
 *
 * NOTE: `textScale` (zoom) is intentionally NOT included here anymore — it
 * lives in `getWidgetContentStyle` so it can be applied on the inner content
 * wrapper, NOT the grid-cell wrapper. Applying `zoom` to a CSS grid cell
 * sporadically fails to propagate into the rendered subtree on the
 * dashboard render path (visible bug: dashboard weather widget ignored
 * its textScale even though the screensaver's identical code path
 * honored it). Moving the zoom inward isolates it from the grid layout
 * algorithm and makes scaling deterministic across both views.
 */
/**
 * Fills that let the wallpaper show through instead of painting a colour:
 * 'frosted' (a white tint and blur) and 'glass' (the theme's own card colour,
 * see-through, and blur; docs/DESIGN.md "Cards").
 */
export function isSeeThroughFill(c: string | undefined): boolean {
  return c === 'frosted' || c === 'glass';
}

export function getWidgetStyle(w: WidgetConfig): CSSProperties | undefined {
  if (!w.backgroundColor && !w.outlineColor && !w.textColor) return undefined;
  const style: CSSProperties = { borderRadius: '0.5rem' };

  if (w.backgroundColor === 'glass') {
    // The card's own colour, so light themes get light glass and dark themes
    // dark glass, and the theme's text stays readable on it. Both values are
    // CSS properties, so Performance Mode can drop the blur and thicken the
    // glass in one place (globals.css).
    style.backgroundColor = 'hsl(var(--card) / var(--ds-glass-alpha))';
    style.backdropFilter = 'var(--ds-glass-filter)';
    (style as Record<string, string>).WebkitBackdropFilter = 'var(--ds-glass-filter)';
  } else if (w.backgroundColor === 'frosted') {
    // Blur intensity mapped from backgroundOpacity: 0.25=light, 0.5=med, 0.75=heavy, 1=max
    const intensity = w.backgroundOpacity ?? 0.5;
    const blurPx = Math.round(intensity * 24); // 6px to 24px
    const tintOpacity = 0.08 + intensity * 0.12; // 0.08 to 0.20
    style.backgroundColor = `rgba(255,255,255,${tintOpacity})`;
    style.backdropFilter = `blur(${blurPx}px) saturate(${1 + intensity * 0.3})`;
    (style as Record<string, string>).WebkitBackdropFilter = `blur(${blurPx}px) saturate(${1 + intensity * 0.3})`;
  } else if (w.backgroundColor && w.backgroundColor !== 'transparent') {
    const opacity = w.backgroundOpacity ?? 1;
    style.backgroundColor = opacity < 1
      ? hexToRgba(w.backgroundColor, opacity)
      : w.backgroundColor;
  }

  if (w.outlineColor && w.outlineColor !== 'transparent') {
    const olOpacity = w.outlineOpacity ?? 1;
    style.border = `2px solid ${olOpacity < 1 ? hexToRgba(w.outlineColor, olOpacity) : w.outlineColor}`;
  }

  if (w.textColor) {
    const txtOpacity = w.textOpacity ?? 1;
    style.color = txtOpacity < 1
      ? hexToRgba(w.textColor, txtOpacity)
      : w.textColor;
  }

  return style;
}

/**
 * Outline "None": no added border, and the card's own perimeter hidden too.
 * The faint outline a widget shows by default is the card's border, not
 * outlineColor, so leaving outlineColor off is not enough. The rule is
 * .prism-outline-none in globals.css.
 */
export function getWidgetOutlineClass(w: WidgetConfig): string {
  return w.outlineColor === 'transparent' ? 'prism-outline-none' : '';
}

/**
 * Style applied to the INSIDE wrapper of a widget cell (not the grid
 * cell itself). Currently just `zoom: textScale` — see getWidgetStyle for
 * the reason this is separated out.
 */
export function getWidgetContentStyle(w: WidgetConfig): CSSProperties | undefined {
  if (!w.textScale || w.textScale === 1) return undefined;
  // Tailwind text classes use rem (root-relative), which ignores parent
  // em/font-size — `zoom` scales everything (rem text, SVG dimensions,
  // layout boxes) proportionally without changing the cell's grid slot.
  return { zoom: w.textScale, ...widgetZoomVars(w.textScale) } as CSSProperties;
}

/**
 * Get a Tailwind text color class based on widget background luminance.
 * Returns empty string if widget has explicit textColor (applied via context).
 */
export function getTextColorClass(w: WidgetConfig, fallback = ''): string {
  if (w.textColor) return '';
  if (!w.backgroundColor || w.backgroundColor === 'transparent' || isSeeThroughFill(w.backgroundColor) || w.backgroundOpacity === 0) return fallback;
  return isLightColor(w.backgroundColor) ? 'text-black' : 'text-white';
}

/** The rows a design uses, down to its lowest widget, and all of the frame it is fitted to when there is one. */
export function designRows(widgets: WidgetConfig[], frameRows = 1): number {
  return Math.max(1, frameRows, ...widgets.map((w) => w.y + w.h));
}

/**
 * The cell a widget is drawn in: what globals.css reads to draw it over a
 * photo (`.widget-cell`, its fill and its corner) and its own colours. The
 * dashboard and its editor both take it from here, so the editor shows what
 * the screen shows.
 */
export function getWidgetCell(w: WidgetConfig, { cols, rows, clear = false }: {
  cols: number;
  rows: number;
  /** On the idle screen a glass card that stays drops its glass. */
  clear?: boolean;
}) {
  // The clock and weather line up by where the tile sits (#988): in a
  // screen corner they hug it, elsewhere they centre; Align overrides.
  const align = w.i === 'clock' || w.i === 'weather'
    ? tileAlign(w, cols, rows, (w.settings?.align as AlignSetting | undefined) ?? null)
    : undefined;
  const fill = w.backgroundColor === 'transparent' ? 'none' : isSeeThroughFill(w.backgroundColor) ? w.backgroundColor : undefined;
  return {
    className: `widget-cell relative overflow-hidden ${getTextColorClass(w)} ${getWidgetOutlineClass(w)} ${clear ? 'idle-clear' : ''}`,
    style: clear ? undefined : getWidgetStyle(w),
    data: {
      'data-corner': align && align.x !== 'center' ? align.x : undefined,
      'data-align-x': align?.x,
      'data-align-y': align?.y,
      'data-fill': fill,
    },
  };
}
