import { nudgeBox, overlapLine, overlappingIds, pastBottom, placeNewWidget } from '../arrangement';

const W = (i: string, x: number, y: number, w: number, h: number, visible = true) => ({ i, x, y, w, h, visible });

describe('placeNewWidget (#1520)', () => {
  it('uses a free place at the widget\'s own size inside the screen', () => {
    expect(placeNewWidget([W('clock', 0, 0, 12, 9)], { w: 12, h: 9 }, 27)).toEqual({ x: 12, y: 0, w: 12, h: 9 });
  });

  it('on a full screen, tries a smaller size before anything lands below the bottom', () => {
    // Every row is full but a 10x8 hole at the bottom right.
    const full = [W('a', 0, 0, 48, 19), W('b', 0, 19, 38, 8)];
    const at = placeNewWidget(full, { w: 28, h: 18 }, 27);
    expect(at).toEqual({ x: 38, y: 19, w: 8, h: 6 });
    expect(at.y + at.h).toBeLessThanOrEqual(27);
  });

  it('with no room at all, goes small at the top left, inside the screen', () => {
    const at = placeNewWidget([W('a', 0, 0, 48, 27)], { w: 28, h: 18 }, 27);
    expect(at).toEqual({ x: 0, y: 0, w: 8, h: 6 });
  });

  it('keeps a widget\'s minimum size when shrinking it', () => {
    const at = placeNewWidget([W('a', 0, 0, 48, 27)], { w: 28, h: 18, minW: 10, minH: 7 }, 27);
    expect(at).toMatchObject({ w: 10, h: 7 });
  });
});

describe('overlaps and past the bottom (#1520)', () => {
  const label = (id: string) => id[0]!.toUpperCase() + id.slice(1);

  it('names each pair that covers the same cells, and only shown widgets', () => {
    const ws = [W('clock', 0, 0, 6, 6), W('chores', 4, 4, 6, 6), W('tasks', 20, 0, 6, 6), W('meals', 0, 0, 6, 6, false)];
    expect(overlapLine(ws, label)).toBe('Clock overlaps Chores.');
    expect([...overlappingIds(ws)].sort()).toEqual(['chores', 'clock']);
  });

  it('widgets that only touch do not overlap', () => {
    expect(overlapLine([W('clock', 0, 0, 6, 6), W('chores', 6, 0, 6, 6)], label)).toBeNull();
  });

  it('names the widgets reaching past the screen\'s last row', () => {
    expect(pastBottom([W('clock', 0, 0, 6, 27), W('tasks', 0, 22, 6, 6), W('meals', 0, 40, 6, 6, false)], 27)).toEqual(['tasks']);
  });
});

describe('nudging a widget with buttons (#1536)', () => {
  const at = { rows: 27, cols: 48, minW: 4, minH: 3 };
  const box = { x: 10, y: 10, w: 8, h: 6 };

  it('moves or sizes it by one cell, and nothing else', () => {
    expect(nudgeBox(box, 'left', at)).toEqual({ ...box, x: 9 });
    expect(nudgeBox(box, 'right', at)).toEqual({ ...box, x: 11 });
    expect(nudgeBox(box, 'up', at)).toEqual({ ...box, y: 9 });
    expect(nudgeBox(box, 'down', at)).toEqual({ ...box, y: 11 });
    expect(nudgeBox(box, 'narrower', at)).toEqual({ ...box, w: 7 });
    expect(nudgeBox(box, 'wider', at)).toEqual({ ...box, w: 9 });
    expect(nudgeBox(box, 'shorter', at)).toEqual({ ...box, h: 5 });
    expect(nudgeBox(box, 'taller', at)).toEqual({ ...box, h: 7 });
  });

  it('stops at the edges of the screen and at its smallest size', () => {
    const topLeft = { x: 0, y: 0, w: 4, h: 3 };
    for (const n of ['left', 'up', 'narrower', 'shorter'] as const) expect(nudgeBox(topLeft, n, at)).toBeNull();
    const bottomRight = { x: 40, y: 21, w: 8, h: 6 };
    for (const n of ['right', 'down', 'wider', 'taller'] as const) expect(nudgeBox(bottomRight, n, at)).toBeNull();
  });

  it('brings one past the bottom back up, never lower', () => {
    const past = { x: 0, y: 25, w: 8, h: 6 };
    expect(nudgeBox(past, 'down', at)).toBeNull();
    expect(nudgeBox(past, 'taller', at)).toBeNull();
    expect(nudgeBox(past, 'up', at)).toEqual({ ...past, y: 24 });
  });
});
