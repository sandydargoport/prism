import { overlapLine, overlappingIds, pastBottom, placeNewWidget } from '../arrangement';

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
