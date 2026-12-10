import { aheadTarget, alongUsualPath, combineTraces, metres, pathAhead, pointAlong, routeAhead, stopsAhead, thinPath, type LngLat } from '../routeAhead';

// An L-shaped usual path at the equator, a point every ~11 m: east 0.003°, then north.
const east: LngLat[] = Array.from({ length: 31 }, (_, i) => [i * 0.0001, 0]);
const north: LngLat[] = Array.from({ length: 30 }, (_, i) => [0.003, (i + 1) * 0.0001]);
const usual = [...east, ...north];

const stop = (key: string, lng: number, lat: number, passed = false) => ({ key, lng, lat, passed });
const stops = [stop('a', 0, 0, true), stop('mine', 0.003, 0.002), stop('school', 0.003, 0.003)];

describe('thinPath', () => {
  it('keeps the ends and drops points closer than a few metres', () => {
    const thin = thinPath(usual);
    expect(thin[0]).toEqual(usual[0]);
    expect(thin.at(-1)).toEqual(usual.at(-1));
    expect(thin.length).toBeLessThan(usual.length);
  });
});

describe('aheadTarget', () => {
  it('heads for our stop, then the end of the route', () => {
    expect(aheadTarget(stops, 'mine')?.key).toBe('mine');
    expect(aheadTarget(stops.map((s) => (s.key === 'mine' ? { ...s, passed: true } : s)), 'mine')?.key).toBe('school');
    expect(aheadTarget(stops.map((s) => ({ ...s, passed: true })), 'mine')).toBeNull();
  });
});

describe('pathAhead', () => {
  it('follows the usual path round the corner from the bus to the stop', () => {
    const line = pathAhead(usual, [0.001, 0.00005], [0.003, 0.002])!;
    expect(line[0]).toEqual([0.001, 0.00005]);
    expect(line.at(-1)).toEqual([0.003, 0.002]);
    expect(line).toContainEqual([0.003, 0]); // the corner
  });

  it('matches the pass that heads the way the bus does', () => {
    // Out east along one street, back west along it, then north to the stop.
    // Points are a step (~11 m) apart; the way back runs a fifth of a step north.
    const step = 1e-4;
    const out: LngLat[] = Array.from({ length: 11 }, (_, i) => [i * step, 0]);
    const back: LngLat[] = Array.from({ length: 10 }, (_, i) => [(9 - i) * step, step / 5]);
    const up: LngLat[] = Array.from({ length: 10 }, (_, i) => [0, step / 5 + (i + 1) * step]);
    const loop = [...out, ...back, ...up];
    const stopAt: LngLat = [0, 10 * step];
    const bus: LngLat = [5 * step, step / 10];
    // Heading west, the bus is on the way back: the line skips the trip out.
    const west = pathAhead(loop, bus, stopAt, 270)!;
    expect(west.length).toBeLessThan(18);
    // Heading east, it is on the way out and has the whole loop ahead.
    const eastbound = pathAhead(loop, bus, stopAt, 90)!;
    expect(eastbound.length).toBeGreaterThan(west.length);
  });

  it('starts from the first pass when the path ends where it began', () => {
    // Out of the depot east 300 m, north 300 m, then back the same way to the depot.
    const M = 1 / 111_320;
    const xy = (x: number, y: number): LngLat => [x * M, y * M];
    const out = [...Array.from({ length: 31 }, (_, i) => xy(i * 10, 0)), ...Array.from({ length: 30 }, (_, i) => xy(300, (i + 1) * 10))];
    const loop = [...out, ...[...out].reverse().slice(1, -1), xy(0, 3)];
    // Parked at the depot with no heading yet, a little nearer where the route
    // ends than where it starts; the stop is up the north leg.
    const line = pathAhead(loop, xy(1, 4), xy(300, 250));
    expect(line).not.toBeNull();
    expect(line!.some((p) => metres(p, xy(300, 0)) < 1)).toBe(true);
  });

  it('gives up when the bus is off the usual path or past the target', () => {
    expect(pathAhead(usual, [0.001, 0.005], [0.003, 0.002])).toBeNull();
    expect(pathAhead(usual, [0.003, 0.0025], [0.003, 0.002])).toBeNull();
  });
});

describe('routeAhead', () => {
  it('falls back to straight lines through the stops still to come', () => {
    const line = routeAhead(null, stops, 'mine', [0.001, 0])!;
    expect(line).toEqual(stopsAhead(stops, [0.001, 0], stops[1]!));
    expect(line).toEqual([[0.001, 0], [0.003, 0.002]]);
    expect(metres(line[0]!, line[1]!)).toBeGreaterThan(200);
  });

  it('uses the usual path when the bus is on it', () => {
    expect(routeAhead(usual, stops, 'mine', [0.001, 0])!.length).toBeGreaterThan(10);
  });
});

describe('pointAlong', () => {
  const corner: LngLat[] = [[0, 0], [0.001, 0], [0.001, 0.001]]; // east ~111 m, then north
  it('walks the line and turns with it', () => {
    const before = pointAlong(corner, 50);
    expect(before.heading).toBeCloseTo(90, 0);
    expect(metres(before.point, [0, 0])).toBeCloseTo(50, 0);
    const after = pointAlong(corner, 161);
    expect(after.heading).toBeCloseTo(0, 0);
    expect(metres(after.point, [0.001, 0])).toBeCloseTo(161 - metres([0, 0], [0.001, 0]), 0);
  });
  it('stops at the end', () => {
    expect(pointAlong(corner, 10_000).point).toEqual([0.001, 0.001]);
  });
});

describe('combineTraces', () => {
  // Metres to degrees at the equator, where a degree is the same both ways.
  const M = 1 / 111_320;
  const xy = (x: number, y: number): LngLat => [x * M, y * M];
  // A road east 200 m, then north 200 m; `s` is the distance along it.
  const onRoad = (s: number): LngLat => (s <= 200 ? xy(s, 0) : xy(200, s - 200));
  const sampled = (offset: number, every = 60) =>
    Array.from({ length: Math.floor((400 - offset) / every) + 1 }, (_, i) => onRoad(offset + i * every));
  const corner = xy(200, 0);

  /** How close a drawn line comes to `p`, in metres. */
  const gap = (line: LngLat[], p: LngLat) => {
    let best = Infinity;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1]!, line[i]!];
      for (let t = 0; t <= 1; t += 0.01) best = Math.min(best, metres([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], p));
    }
    return best;
  };


  it('draws a straight road straight, not wobbling with the GPS (#1510)', () => {
    // Three trips down a straight 600 m road, each fix 8 to 12 m off it,
    // alternating sides: what GPS does along a street.
    const trips = [0, 1, 2].map((day) => Array.from({ length: 50 }, (_, k) => {
      const x = k * 12 + day * 4;
      const side = (k + day) % 2 === 0 ? 1 : -1;
      return xy(x, side * (8 + ((k * 7 + day * 3) % 5)));
    }));
    const pooled = combineTraces(trips);
    // Away from the ends, which stay at the trip's ends.
    const middle = pooled.filter((p) => p[0] / M > 60 && p[0] / M < 540);
    expect(middle.length).toBeGreaterThan(10);
    const sideways = Math.max(...middle.map((p) => Math.abs(p[1] / M)));
    expect(sideways).toBeLessThan(5);
  });
  it('fills in a corner that every single trip cuts', () => {
    // A fix every 60 m, landing in a different place each day, none within 10 m of the corner.
    const trips = [0, 10, 30, 40, 50, 55].map((o) => sampled(o));
    const single = Math.min(...trips.map((t) => gap(t, corner)));
    const pooled = combineTraces(trips);
    expect(gap(pooled, corner)).toBeLessThan(single);
    expect(gap(pooled, corner)).toBeLessThan(8);
  });

  it('pools every trip of a route that ends where it began', () => {
    // A square loop 400 m a side from the depot and back to it; `s` is the distance along it.
    const loop = (s: number): LngLat =>
      s <= 400 ? xy(s, 0) : s <= 800 ? xy(400, s - 400) : s <= 1200 ? xy(1200 - s, 400) : xy(0, 1600 - s);
    const depot = xy(0, 0);
    const along = (from: number, every: number) =>
      Array.from({ length: Math.floor((1599 - from) / every) + 1 }, (_, i) => loop(from + i * every));
    // The trip with the most fixes started recording out on the road and ended at the depot;
    // the others start at the depot, so their first fix is nearest the end of that trip.
    const trips = [
      [...along(30, 100), depot],
      ...[20, 60, 90, 120, 140].map((o) => [depot, ...along(o, 150), depot]),
    ];
    const pooled = combineTraces(trips);
    // No one trip has a fix within 10 m of a corner; pooled, the path turns each one.
    for (const corner of [xy(400, 0), xy(400, 400), xy(0, 400)]) {
      expect(Math.min(...trips.map((t) => gap(t, corner)))).toBeGreaterThan(8);
      expect(gap(pooled, corner)).toBeLessThan(15);
    }
  });

  it('does not zigzag on the spot where the bus waited at a stop', () => {
    // A road east 300 m; each day the bus waits at 150 m, its fixes scattered 15 m round the stop.
    let seed = 1;
    const wander = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const day = (o: number) => [
      ...Array.from({ length: 5 }, (_, i) => xy(o + i * 30, 0)),
      ...Array.from({ length: 12 }, () => xy(150 + wander() * 15, wander() * 10)),
      ...Array.from({ length: 5 }, (_, i) => xy(180 + o + i * 30, 0)),
    ];
    const pooled = combineTraces([0, 10, 20, 5, 15].map(day));
    const heading = (a: LngLat, b: LngLat) => (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI;
    // No short step out and straight back: drawn, that is a scribble on the spot.
    for (let i = 2; i < pooled.length; i++) {
      const [a, b, c] = [pooled[i - 2]!, pooled[i - 1]!, pooled[i]!];
      if (metres(a, b) >= 20 || metres(b, c) >= 20) continue;
      const turn = Math.abs(((heading(b, c) - heading(a, b) + 540) % 360) - 180);
      expect(turn).toBeLessThanOrEqual(150);
    }
  });

  it('keeps a street driven out and back in order', () => {
    const outAndBack = (o: number) => [
      ...Array.from({ length: 15 }, (_, i) => xy(o + i * 20, 0)),
      ...Array.from({ length: 15 }, (_, i) => xy(300 - o - i * 20, 0)),
    ];
    const pooled = combineTraces([outAndBack(0), outAndBack(7), outAndBack(13)]);
    const x = (p: LngLat) => p[0] / M;
    expect(x(pooled[0]!)).toBeLessThan(30);
    expect(Math.max(...pooled.map(x))).toBeGreaterThan(270);
    expect(x(pooled.at(-1)!)).toBeLessThan(30);
  });

  it("leaves out one day's detour", () => {
    const usual = [sampled(0, 20), sampled(10, 20)];
    // A sparser trip that swung 100 m off the road halfway along the first leg.
    const detour = sampled(5, 40).map((p, i) => (i === 2 ? xy(p[0] / M, 100) : p));
    const pooled = combineTraces([...usual, detour]);
    expect(Math.max(...pooled.map((p) => p[1] / M).filter((_, i) => pooled[i]![0] / M < 190))).toBeLessThan(5);
  });

  it('keeps a curved street curved', () => {
    // A street bending through half a circle of 120 m radius, as residential
    // streets do. Each trip has a fix every 20 m, a few metres off the road.
    const R = 120;
    const onArc = (s: number, side = 0): LngLat => {
      const a = s / R;
      return xy((R + side) * Math.sin(a), R - (R + side) * Math.cos(a));
    };
    const length = Math.PI * R;
    const trips = [0, 5, 10, 15].map((o) =>
      Array.from({ length: Math.floor((length - o) / 20) + 1 }, (_, i) => onArc(o + i * 20, [2, -3, 1, -2, 3][i % 5]!)));
    const pooled = combineTraces(trips);
    // Everywhere along the drawn line, between its points too, stays near the street.
    const offArc = (p: LngLat) => Math.abs(Math.hypot(p[0] / M, p[1] / M - R) - R);
    let worst = 0;
    for (let i = 1; i < pooled.length; i++) {
      const [a, b] = [pooled[i - 1]!, pooled[i]!];
      for (let t = 0; t <= 1; t += 0.1) worst = Math.max(worst, offArc([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]));
    }
    expect(worst).toBeLessThan(4);
  });

  it('follows the way most trips went, not the trip with the most fixes', () => {
    // Three trips drive the L. One more, with twice the fixes, went straight on
    // east instead of turning north.
    const usualTrips = [0, 7, 14].map((o) => sampled(o, 20));
    const oneOff = Array.from({ length: 41 }, (_, i) => xy(i * 10, 0));
    const pooled = combineTraces([...usualTrips, oneOff]);
    // The north leg is there, end to end.
    expect(gap(pooled, xy(200, 100))).toBeLessThan(15);
    expect(gap(pooled, xy(200, 195))).toBeLessThan(15);
    // And the one-off street east of the corner is not.
    expect(gap(pooled, xy(350, 0))).toBeGreaterThan(100);
  });

  it('is empty with nothing to go on', () => {
    expect(combineTraces([])).toEqual([]);
    expect(combineTraces([[xy(0, 0)]])).toEqual([]);
  });
});


describe('alongUsualPath', () => {
  const M = 1 / 111_320;
  const xy = (x: number, y: number): LngLat => [x * M, y * M];
  // The usual path: a road east 200 m, then north 200 m, a point every 10 m.
  const road: LngLat[] = [
    ...Array.from({ length: 21 }, (_, i) => xy(i * 10, 0)),
    ...Array.from({ length: 20 }, (_, i) => xy(200, (i + 1) * 10)),
  ];
  const corner = xy(200, 0);
  /** Distance from `p` to the road, in metres. */
  const offRoad = (p: LngLat) => {
    const [x, y] = [p[0] / M, p[1] / M];
    const clamp = (v: number) => Math.min(200, Math.max(0, v));
    return Math.min(Math.hypot(x - clamp(x), y), Math.hypot(x - 200, y - clamp(y)));
  };
  const near = (a: LngLat, b: LngLat) => metres(a, b) < 0.5;
  // Today's fixes every 40 m along the road, wandering 15 m either side of it.
  const wobbly: LngLat[] = Array.from({ length: 10 }, (_, i) => {
    const s = i * 40 + 10;
    const side = i % 2 === 0 ? 15 : -15;
    return s <= 200 ? xy(s, side) : xy(200 + side, s - 200);
  });

  it('draws a wobbly trace on the road, corner included, and ends at the newest fix', () => {
    const line = alongUsualPath(wobbly, road);
    const body = line.slice(0, -1);
    for (const p of body) expect(offRoad(p)).toBeLessThan(0.5);
    expect(line.some((p) => near(p, corner))).toBe(true);
    expect(line.at(-1)).toEqual(wobbly.at(-1));
    // Joined up raw, the same fixes zigzag 15 m off the road.
    expect(Math.max(...wobbly.map(offRoad))).toBeGreaterThan(14);
  });

  it('never draws the bus backing up while it stands still', () => {
    const waiting = [xy(50, 3), xy(48, -4), xy(51, 2), xy(47, 5), xy(90, 2)];
    const line = alongUsualPath(waiting, road);
    const x = line.map((p) => p[0] / M);
    for (let i = 1; i < x.length; i++) expect(x[i]!).toBeGreaterThanOrEqual(x[i - 1]! - 1e-6);
  });

  it('keeps a detour where it was reported, then rejoins the road', () => {
    const detour = [xy(10, 0), xy(50, 2), xy(70, 100), xy(100, 100), xy(130, 100), xy(150, -3), xy(190, 1)];
    const line = alongUsualPath(detour, road);
    expect(line).toContainEqual(xy(70, 100));
    expect(line).toContainEqual(xy(100, 100));
    expect(line).toContainEqual(xy(130, 100));
    // Not filled in along the road between where it left and where it came back.
    expect(line.some((p) => near(p, xy(100, 0)))).toBe(false);
    expect(offRoad(line[line.length - 2]!)).toBeLessThan(0.5);
  });

  it('keeps to the road through one or two stray fixes', () => {
    // A fix 60 m off the road mid-trace, then two in a row: GPS noise in a bus loop.
    const stray = [xy(10, 0), xy(40, 2), xy(60, 60), xy(80, -1), xy(110, 2), xy(130, -70), xy(150, 50), xy(170, 1), xy(195, 0)];
    const line = alongUsualPath(stray, road);
    for (const p of line) expect(offRoad(p)).toBeLessThan(2.5);
    // The road between, not a gap: the line runs on past where the strays were.
    expect(line.some((p) => near(p, xy(140, 0)))).toBe(true);
  });

  it('keeps to the road on a pooled path that still wanders', () => {
    // Pooled fixes wander up to 12 m either side of the L, and so does the pooled path.
    const pooled = combineTraces([0, 4, 8].map((o) => Array.from({ length: 40 }, (_, i) => {
      const s = o + i * 10;
      const side = [6, -9, 12, -4, 10, -12][i % 6]!;
      return s <= 200 ? xy(s, side) : xy(200 + side, s - 200);
    })));
    for (const p of pooled) expect(offRoad(p)).toBeLessThan(13);
    const line = alongUsualPath(wobbly, pooled);
    expect(line.length).toBeGreaterThan(3);
    for (const p of line.slice(0, -1)) expect(offRoad(p)).toBeLessThan(15);
    // Drawn along the pooled path itself, not across it.
    const toPooled = (p: LngLat) => {
      let best = Infinity;
      for (let i = 1; i < pooled.length; i++) {
        const [a, b] = [pooled[i - 1]!, pooled[i]!];
        for (let t = 0; t <= 1; t += 0.05) best = Math.min(best, metres([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], p));
      }
      return best;
    };
    for (const p of line.slice(0, -1)) expect(toPooled(p)).toBeLessThan(1);
    expect(line.at(-1)).toEqual(wobbly.at(-1));
  });

  it('joins a loop where the trip starts, though the path ends at the same place', () => {
    // The usual path round a square loop 400 m a side, from just out of the depot back into it.
    const loop: LngLat[] = [];
    for (let s = 30; s <= 1600; s += 10) {
      loop.push(s <= 400 ? xy(s, 0) : s <= 800 ? xy(400, s - 400) : s <= 1200 ? xy(1200 - s, 400) : xy(0, 1600 - s));
    }
    // Today: a fix at the depot, then one every 150 m, either side of the first corner.
    const today = [xy(0, 0), xy(130, 0), xy(280, 0), xy(400, 30), xy(400, 180)];
    const line = alongUsualPath(today, loop);
    const passes = (p: LngLat) => line.some((q) => metres(p, q) < 1);
    expect(passes(xy(400, 0))).toBe(true);
    expect(line.at(-1)).toEqual(today.at(-1));
  });

  it('keeps to the pass heading the way the bus does on a street used twice', () => {
    // East along the street, back west along it 20 m over, then north.
    const twice: LngLat[] = [
      ...Array.from({ length: 41 }, (_, i) => xy(i * 10, 0)),
      ...Array.from({ length: 41 }, (_, i) => xy(400 - i * 10, 20)),
      ...Array.from({ length: 28 }, (_, i) => xy(0, 30 + i * 10)),
    ];
    // Heading east, a little nearer the westbound pass.
    const today = [xy(40, 12), xy(80, 12), xy(120, 12)];
    const line = alongUsualPath(today, twice);
    for (const p of line.slice(0, -1)) expect(Math.abs(p[1] / M)).toBeLessThan(1);
    expect(line.some((p) => metres(p, xy(80, 0)) < 1)).toBe(true);
    expect(line.at(-1)).toEqual(today.at(-1));
  });

  it('is the trace smoothed, from its first fix to its newest, without a usual path (#1510)', () => {
    // Today's fixes down a straight road, 8 to 12 m off it on alternating sides.
    const jagged = Array.from({ length: 40 }, (_, k) => xy(k * 12, (k % 2 ? 1 : -1) * (8 + (k % 5))));
    for (const usual of [null, []]) {
      const line = alongUsualPath(jagged, usual);
      expect(line[0]).toEqual(jagged[0]);
      expect(line.at(-1)).toEqual(jagged.at(-1));
      const middle = line.filter((p) => p[0] / M > 40 && p[0] / M < 430);
      expect(Math.max(...middle.map((p) => Math.abs(p[1] / M)))).toBeLessThan(5);
    }
  });
});
