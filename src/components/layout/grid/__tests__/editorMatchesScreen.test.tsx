/**
 * @jest-environment jsdom
 */
/**
 * The editor draws a widget as the screen does. globals.css draws a clear
 * widget over a photo in white, and its events as thin lines, by the cell's
 * class, fill and corner; the editor's cells had none of them, so its clock
 * was dark and its events solid blocks.
 */
import React from 'react';
import { render } from '@testing-library/react';
import { CssGridDisplay } from '../CssGridDisplay';
import { CssGridEditor } from '../CssGridEditor';
import { DASHBOARD_THEME } from '../gridEditorTypes';
import type { WidgetConfig } from '@/lib/hooks/useLayouts';

const SEEN = ['data-fill', 'data-corner', 'data-align-x', 'data-align-y', 'style'];

const layout = [
  { i: 'clock', x: 0, y: 0, w: 16, h: 6, backgroundColor: 'transparent', outlineColor: 'transparent' },
  { i: 'weather', x: 34, y: 21, w: 14, h: 6, backgroundColor: 'glass' },
  { i: 'calendar', x: 0, y: 6, w: 34, h: 21, backgroundColor: 'transparent', textColor: '#ffffff' },
  { i: 'chores', x: 34, y: 6, w: 14, h: 6, backgroundColor: 'frosted' },
  { i: 'tasks', x: 34, y: 12, w: 14, h: 9, backgroundColor: '#112233', outlineColor: '#ff0000' },
] as WidgetConfig[];

/** What the styles read from a widget's cell, without where the grid puts it. */
function look(cell: HTMLElement) {
  cell.style.gridColumn = '';
  cell.style.gridRow = '';
  cell.style.pointerEvents = '';
  const classes = ['widget-cell', 'idle-clear', 'prism-outline-none', 'text-white', 'text-black'].filter((c) => cell.classList.contains(c));
  return { classes, ...Object.fromEntries(SEEN.map((a) => [a, cell.getAttribute(a)])) };
}

const renderWidget = (w: WidgetConfig) => <div>{w.i}</div>;

function both(id: string, idleClear: boolean) {
  const screen = render(<CssGridDisplay layout={layout} renderWidget={renderWidget} idleClear={idleClear} />);
  const editor = render(
    <CssGridEditor layout={layout} renderWidget={renderWidget} idleClear={idleClear} onLayoutChange={() => {}} onSelectWidget={() => {}}
      cellSize={30} margin={8} containerPadding={12} cols={48} totalCols={48} totalRows={47} selectedWidget={null} theme={DASHBOARD_THEME} />,
  );
  return {
    screen: look(screen.container.querySelector(`[data-widget="${id}"]`) as HTMLElement),
    editor: look(editor.container.querySelector(`[data-editor-widget="${id}"] .widget-cell`) as HTMLElement),
  };
}

describe('the editor draws a widget as the screen does', () => {
  it.each(layout.map((w) => w.i))('%s, in use and idle', (id) => {
    for (const idle of [false, true]) {
      const { screen, editor } = both(id, idle);
      expect(editor).toEqual(screen);
    }
  });

  it('a clear clock in a corner has what turns it white over a photo', () => {
    expect(both('clock', false).editor).toMatchObject({ 'data-fill': 'none', 'data-corner': 'left', classes: ['widget-cell', 'prism-outline-none'] });
  });
});
