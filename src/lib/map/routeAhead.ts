/**
 * The road still ahead of the bus, drawn dashed so it never passes for a
 * position the bus reported.
 *
 * Bus routes repeat day to day, so the best guess at the streets ahead is the
 * usual path, pooled from recent trips (combineTraces): from the point nearest
 * the bus to the point nearest where it is headed. With no earlier trip, or with the bus well off that
 * path (a detour, a new route), it falls back to straight lines through the
 * stops still to come. Pure, so it can be tested without a map.
 *
 * A run can use the same street twice (the leg out of the depot and the
 * route proper, say), so the bus is matched only to parts of the path that
 * head the same way it does. Mornings and afternoons are separate routes, so
 * each follows its own earlier trips.
 */

export type LngLat = [number, number];

/** Further than this from the usual path, the bus is not on it today. */
export const OFF_PATH_M = 150;
/** Two passes this close to the bus are both where it is. */
const SAME_PLACE_M = 20;
/** A path piece turned further than this from the bus's heading is another pass. */
const SAME_WAY_DEG = 90;
/** Points closer than this add nothing to a line at map zoom. */
const THIN_M = 15;

interface AheadStop {
  key: string;
  lat: number;
  lng: number;
  passed: boolean;
}

/** Flat-earth metres, good enough across a town. */
export function metres(a: LngLat, b: LngLat): number {
  const dx = (b[0] - a[0]) * 111_320 * Math.cos((a[1] * Math.PI) / 180);
  const dy = (b[1] - a[1]) * 111_320;
  return Math.hypot(dx, dy);
}

/** Drops points within THIN_M of the last one kept; always keeps the end. */
export function thinPath(points: LngLat[]): LngLat[] {
  if (points.length <= 2) return points;
  const out: LngLat[] = [points[0]!];
  for (let i = 1; i < points.length - 1; i++) {
    if (metres(out[out.length - 1]!, points[i]!) >= THIN_M) out.push(points[i]!);
  }
  out.push(points[points.length - 1]!);
  return out;
}

/** Compass bearing from a to b, degrees. */
function bearing(a: LngLat, b: LngLat): number {
  const dx = (b[0] - a[0]) * Math.cos((a[1] * Math.PI) / 180);
  const dy = b[1] - a[1];
  return ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
}

/** Whether the line from a to b runs within SAME_WAY_DEG of `heading`. */
function runsWay(a: LngLat, b: LngLat, heading: number): boolean {
  if (a === b) return true;
  return Math.abs(((bearing(a, b) - heading + 540) % 360) - 180) <= SAME_WAY_DEG;
}

/** How far the line a-b-c turns at b, degrees. */
function turn(a: LngLat, b: LngLat, c: LngLat): number {
  return Math.abs(((bearing(b, c) - bearing(a, b) + 540) % 360) - 180);
}

function sameWay(path: LngLat[], i: number, heading: number): boolean {
  return runsWay(path[Math.max(0, i - 1)]!, path[Math.min(path.length - 1, i + 1)]!, heading);
}

/**
 * The index of the point nearest `p` at or after `from`, and how far it is;
 * with a heading, only points where the path runs that way.
 */
function nearest(path: LngLat[], p: LngLat, from = 0, heading: number | null = null): { index: number; m: number } {
  let index = -1;
  let m = Infinity;
  for (let i = from; i < path.length; i++) {
    if (heading !== null && !sameWay(path, i, heading)) continue;
    const d = metres(path[i]!, p);
    if (d < m) { m = d; index = i; }
  }
  return { index, m };
}

/**
 * Where the dashed line ends: our stop until the bus has been there, then the
 * end of the route (the school in the morning).
 */
export function aheadTarget(stops: AheadStop[], riderStopKey: string | null): AheadStop | null {
  const rider = stops.find((s) => s.key === riderStopKey && !s.passed);
  if (rider) return rider;
  const last = stops[stops.length - 1];
  return last && !last.passed ? last : null;
}

/**
 * The line from the bus to `target` along the usual path, or null when the
 * bus or the target is not near it, or the target lies behind the bus on it.
 */
export function pathAhead(
  usual: LngLat[], bus: LngLat, target: LngLat, heading: number | null = null,
): LngLat[] | null {
  if (usual.length < 2) return null;
  const along = (from: { index: number; m: number }) => {
    if (from.index < 0 || from.m > OFF_PATH_M) return null;
    const to = nearest(usual, target, from.index);
    if (to.m > OFF_PATH_M || to.index <= from.index) return null;
    return [bus, ...usual.slice(from.index + 1, to.index + 1), target];
  };
  const first = nearest(usual, bus, 0, heading);
  const line = along(first);
  if (line) return line;
  // A place the path passes twice (the depot, at both ends) can match the
  // pass after the target. Try again on the path up to the target, but only
  // when the bus is as near that earlier pass, not when it is past the target.
  const end = nearest(usual, target).index;
  if (end <= 0) return null;
  const earlier = nearest(usual.slice(0, end), bus, 0, heading);
  return earlier.m <= first.m + SAME_PLACE_M ? along(earlier) : null;
}

/** Straight lines from the bus through the stops still to come, up to `target`. */
export function stopsAhead(stops: AheadStop[], bus: LngLat, target: AheadStop): LngLat[] {
  const end = stops.indexOf(target);
  const between = stops.slice(0, end + 1).filter((s) => !s.passed);
  return [bus, ...between.map((s): LngLat => [s.lng, s.lat])];
}

/** The road ahead to draw, or null when there is nowhere left to go. */
export function routeAhead(
  usual: LngLat[] | null,
  stops: AheadStop[],
  riderStopKey: string | null,
  bus: LngLat,
  heading: number | null = null,
): LngLat[] | null {
  const target = aheadTarget(stops, riderStopKey);
  if (!target) return null;
  return (usual && pathAhead(usual, bus, [target.lng, target.lat], heading)) ?? stopsAhead(stops, bus, target);
}

/**
 * The point `m` metres along `line` and the way the line runs there, so a
 * guess between real positions follows the road round a corner instead of
 * running straight on. Stops at the end of the line.
 */
export function pointAlong(line: LngLat[], m: number): { point: LngLat; heading: number } {
  let left = Math.max(0, m);
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const b = line[i]!;
    const len = metres(a, b);
    if (len === 0) continue;
    if (left <= len) {
      const t = left / len;
      return { point: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], heading: bearing(a, b) };
    }
    left -= len;
  }
  const n = line.length;
  return { point: line[n - 1]!, heading: n >= 2 ? bearing(line[n - 2]!, line[n - 1]!) : 0 };
}

/** The pooled path averages fixes in pieces this long along the route. */
export const PIECE_M = 10;
/** A fix further than this from the reference line is not on today's usual route (a detour). */
const OFF_REFERENCE_M = 40;
/** How far ahead along the reference the next fix is looked for; covers a 30 s gap at speed. */
const SEARCH_AHEAD_M = 800;

interface Placed { along: number; m: number; seg: number }

/**
 * Where `p` falls on `line`, searching segments from `from` up to `limit`
 * metres on; with a heading, only segments that run that way, so a street the
 * route uses twice is matched to the pass the bus is driving.
 */
function place(
  line: LngLat[], cum: number[], p: LngLat, from: number, limit: number, heading: number | null = null,
): Placed | null {
  let best: Placed | null = null;
  for (let i = from; i < line.length - 1 && cum[i]! - cum[from]! <= limit; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    if (heading !== null && !runsWay(a, b, heading)) continue;
    const len = cum[i + 1]! - cum[i]!;
    // Flat metres with `a` as origin.
    const k = 111_320 * Math.cos((a[1] * Math.PI) / 180);
    const bx = (b[0] - a[0]) * k, by = (b[1] - a[1]) * 111_320;
    const px = (p[0] - a[0]) * k, py = (p[1] - a[1]) * 111_320;
    const t = len > 0 ? Math.max(0, Math.min(1, (px * bx + py * by) / (len * len))) : 0;
    const m = Math.hypot(px - bx * t, py - by * t);
    if (!best || m < best.m) best = { along: cum[i]! + len * t, m, seg: i };
  }
  return best;
}

/** A trace's heading is read over at least this far, past GPS wander while it stands still. */
const HEADING_M = 30;

/** The way `trace` heads from fix `k`: toward the first later fix HEADING_M away, or null. */
function headingAt(trace: LngLat[], k: number): number | null {
  for (let i = k + 1; i < trace.length; i++) {
    if (metres(trace[k]!, trace[i]!) >= HEADING_M) return bearing(trace[k]!, trace[i]!);
  }
  return null;
}

/**
 * Each pass of `line` within OFF_REFERENCE_M of `p`, as the nearest place on
 * it; with a heading, only parts of the line that run that way.
 */
function passesNear(line: LngLat[], cum: number[], p: LngLat, heading: number | null): Placed[] {
  const passes: Placed[] = [];
  let pass: Placed | null = null;
  for (let i = 0; i < line.length - 1; i++) {
    const at = place(line, cum, p, i, 0);
    const on = at && at.m <= OFF_REFERENCE_M && (heading === null || runsWay(line[i]!, line[i + 1]!, heading));
    if (on) {
      if (!pass || at.m < pass.m) pass = at;
    } else if (pass && metres(line[i]!, line[i + 1]!) > 0) {
      passes.push(pass);
      pass = null;
    }
  }
  if (pass) passes.push(pass);
  return passes;
}

/** Fixes enough to tell the pass a trace is on from another: a few minutes of driving. */
const JOIN_SCORE_FIXES = 30;

/**
 * How many of `trace`'s next JOIN_SCORE_FIXES fixes from `k` are placed on
 * `line`, in order and only forward from segment `seg`.
 */
function placedForward(line: LngLat[], cum: number[], trace: LngLat[], k: number, seg: number): number {
  let n = 0;
  for (let i = k; i < Math.min(trace.length, k + JOIN_SCORE_FIXES); i++) {
    const at = place(line, cum, trace[i]!, seg, SEARCH_AHEAD_M, i > k ? cameAt(trace, i) : null);
    if (at && at.m <= OFF_REFERENCE_M) { n++; seg = at.seg; }
  }
  return n;
}

/** The way the bus came to fix `k`: from the latest earlier fix HEADING_M away, or null. */
function cameAt(trace: LngLat[], k: number): number | null {
  for (let i = k - 1; i >= 0; i--) {
    if (metres(trace[i]!, trace[k]!) >= HEADING_M) return bearing(trace[i]!, trace[k]!);
  }
  return null;
}

/** How many fixes from the first near the line can be where the trace joins it. */
const JOIN_FIXES = 10;

/**
 * Where `trace` joins `line`: the fix and pass from which the most of its
 * fixes are placed in order. A route can end where it began, or use a street
 * twice, so the pass nearest the first fix can be the last one, and placing
 * forward from there would drop every fix after it. On a tie (a trip just
 * started), the pass running the way the bus heads, then the earliest.
 */
function joinAt(line: LngLat[], cum: number[], trace: LngLat[]): { fix: number; seg: number } | null {
  let best: { fix: number; seg: number; n: number; way: boolean } | null = null;
  let first = -1;
  for (let k = 0; k < trace.length && (first < 0 || k < first + JOIN_FIXES); k++) {
    const heading = headingAt(trace, k);
    const passes = [
      ...(heading === null ? [] : passesNear(line, cum, trace[k]!, heading)),
      ...passesNear(line, cum, trace[k]!, null),
    ].filter((pass, i, all) => all.findIndex((other) => other.seg === pass.seg) === i);
    if (passes.length === 0) continue;
    if (first < 0) first = k;
    // Every fix still to score lies on the best pass so far: nothing later can beat it.
    if (best && best.n >= Math.min(JOIN_SCORE_FIXES, trace.length - k)) break;
    for (const pass of passes) {
      const n = placedForward(line, cum, trace, k, pass.seg);
      const way = heading === null || runsWay(line[pass.seg]!, line[pass.seg + 1]!, heading);
      if (!best || n > best.n || (n === best.n && way && !best.way)) best = { fix: k, seg: pass.seg, n, way };
    }
  }
  return best && { fix: best.fix, seg: best.seg };
}

/**
 * The fix nearest the middle of a piece's fixes, which steadies GPS wobble on
 * a straight road. A real fix, never an average, which could land off the
 * road where a piece takes in both sides of a turn.
 */
function middleFix(fixes: LngLat[]): LngLat {
  const mid: LngLat = [
    fixes.reduce((sum, f) => sum + f[0], 0) / fixes.length,
    fixes.reduce((sum, f) => sum + f[1], 0) / fixes.length,
  ];
  return fixes.reduce((best, f) => (metres(f, mid) < metres(best, mid) ? f : best));
}

/**
 * The trace the others agree with most: the most of their fixes lie within
 * OFF_REFERENCE_M of it and the most of its fixes within that of them, the
 * longer on a tie. combineTraces builds on it,
 * and a fix too far from it is left out, so building on a day the bus went
 * another way would keep that day's streets and drop the usual ones.
 */
function mostTypical(traces: LngLat[][]): LngLat[] {
  const lines = traces.map((t) => {
    const line = thinPath(t);
    const cum = [0];
    for (let i = 1; i < line.length; i++) cum.push(cum[i - 1]! + metres(line[i - 1]!, line[i]!));
    return { line, cum };
  });
  /** How many of `trace`'s fixes lie on trace `j`. */
  const onTrace = (trace: LngLat[], j: number): number => {
    const { line, cum } = lines[j]!;
    let on = 0;
    for (const p of trace) {
      const at = place(line, cum, p, 0, Infinity);
      if (at && at.m <= OFF_REFERENCE_M) on++;
    }
    return on;
  };
  let best = 0;
  let bestScore = -1;
  for (let c = 0; c < traces.length; c++) {
    // Fixes that agree, counted both ways round: a sparse trace's long straight
    // lines between fixes take in others' fixes easily, but few of its own
    // fixes lie on the others when it went its own way.
    let score = 0;
    for (let o = 0; o < traces.length; o++) {
      if (o === c) continue;
      score += onTrace(traces[o]!, c) + onTrace(traces[c]!, o);
    }
    if (score > bestScore || (score === bestScore && traces[c]!.length > traces[best]!.length)) {
      best = c;
      bestScore = score;
    }
  }
  return traces[best]!;
}

/**
 * One path from several trips' traces of the same route. Fixes arrive every
 * 10 to 30 s, so a single trace cuts corners between them; on different days
 * they land in different places. Every fix is placed by its distance along a
 * reference line (the trace with the most fixes, then every pooled fix in
 * route order on a second pass) and each short piece keeps its middle fix, so
 * the path fills in toward the real road with each trip. Each trace is placed
 * in order, only ever moving forward, so a street driven twice (out of the
 * depot and back along the route) keeps both passes in their place. Each
 * trace joins the reference where the most of its fixes then follow on
 * (joinAt), not at the pass nearest its first fix: a route that ends where it
 * began would otherwise place a whole day's trip at its very end, leaving the
 * path as sparse as the one trip it started from.
 */
export function combineTraces(traces: LngLat[][]): LngLat[] {
  const usable = traces.filter((t) => t.length >= 2);
  if (usable.length === 0) return [];
  let reference = thinPath(mostTypical(usable));
  for (let pass = 0; pass < 2 && reference.length >= 2; pass++) {
    const cum = [0];
    for (let i = 1; i < reference.length; i++) cum.push(cum[i - 1]! + metres(reference[i - 1]!, reference[i]!));
    const pieces = new Map<number, { p: LngLat; along: number }[]>();
    for (const trace of usable) {
      const join = joinAt(reference, cum, trace);
      if (!join) continue;
      let seg = join.seg;
      for (let i = join.fix; i < trace.length; i++) {
        const p = trace[i]!;
        // Only ever ahead of where the trace joined the route, on the pass heading its way.
        const at = place(reference, cum, p, seg, SEARCH_AHEAD_M, i > join.fix ? cameAt(trace, i) : null);
        if (!at || at.m > OFF_REFERENCE_M) continue;
        seg = at.seg;
        const key = Math.floor(at.along / PIECE_M);
        pieces.set(key, [...(pieces.get(key) ?? []), { p, along: at.along }]);
      }
    }
    const ordered = [...pieces.entries()].sort((a, b) => a[0] - b[0]).map(([, fixes]) => fixes);
    // The first pass keeps every fix in route order: a reference that already
    // turns every corner the fixes show. Against it the second pass can tell
    // the two sides of a turn apart and keep one fix per piece.
    const next = pass === 0
      ? ordered.flatMap((fixes) => [...fixes].sort((a, b) => a.along - b.along).map((f) => f.p))
      : ordered.map((fixes) => middleFix(fixes.map((f) => f.p)));
    if (next.length < 2) break;
    reference = next;
  }
  // Already one point per piece. Thinning further, or fitting straight lines
  // to the pieces, cuts the corners and turns curved streets into polygons.
  return withoutSpikes(smoothPath(withoutSpikes(reference)));
}

/**
 * How far along the path, each way, a point is averaged with its neighbours.
 * GPS wanders 10 to 30 m either side of the road and the path keeps one fix
 * per 10 m piece, so unsmoothed it wobbles from piece to piece (#1510).
 */
export const SMOOTH_M = 20;
/** How far each way the path is looked along to tell a corner from a wobble. */
const CORNER_SPAN_M = 50;
/** Turned this far over CORNER_SPAN_M each way, the road turns: keep the point. */
const CORNER_DEG = 40;

/**
 * Each point moved to the average of the points within SMOOTH_M of it along
 * the path, except near a corner, where averaging would cut it: there the
 * point stays. The ends stay too, so the line still starts and ends at the
 * trip's ends.
 */
export function smoothPath(path: LngLat[]): LngLat[] {
  if (path.length <= 2) return path;
  // Distances are straight-line from the point, not along the path: along a
  // wobbling path every wobble adds length, and the window would shrink.
  const reach = (line: LngLat[], i: number, step: 1 | -1, m: number) => {
    let j = i;
    while (j + step >= 0 && j + step < line.length && metres(line[i]!, line[j]!) < m) j += step;
    return j;
  };
  const averaged = path.map((p, i) => {
    if (i === 0 || i === path.length - 1) return p;
    const lo = reach(path, i, -1, SMOOTH_M);
    const hi = reach(path, i, 1, SMOOTH_M);
    let x = 0;
    let y = 0;
    for (let j = lo; j <= hi; j++) { x += path[j]![0]; y += path[j]![1]; }
    return [x / (hi - lo + 1), y / (hi - lo + 1)] as LngLat;
  });
  // Corners are read off the averaged line, where a wobble no longer looks
  // like a turn; the points near one keep their place, uncut.
  const corner = averaged.map((p, i) => {
    const a = averaged[reach(averaged, i, -1, CORNER_SPAN_M)]!;
    const b = averaged[reach(averaged, i, 1, CORNER_SPAN_M)]!;
    return a !== p && b !== p && turn(a, p, b) > CORNER_DEG;
  });
  return path.map((p, i) => {
    const lo = reach(path, i, -1, SMOOTH_M);
    const hi = reach(path, i, 1, SMOOTH_M);
    for (let j = lo; j <= hi; j++) if (corner[j]) return p;
    return averaged[i]!;
  });
}

/** A step back this short is GPS wander where the bus stood, not the road. */
const SPIKE_M = 2 * PIECE_M;
/** Turned this far, the path doubles back; a street corner turns far less. */
const DOUBLE_BACK_DEG = 150;

/**
 * Drops points the path steps back from straight away: a short leg out and
 * the next one doubling back. Where the bus waits at a stop, its fixes spread
 * over a few pieces in no order, and drawn one per piece they zigzag on the
 * spot. A real turnaround is longer than SPIKE_M each way and stays.
 */
function withoutSpikes(path: LngLat[]): LngLat[] {
  const out: LngLat[] = [];
  for (let i = 0; i < path.length; i++) {
    const p = path[i]!;
    const prev = out[out.length - 1];
    const next = path[i + 1];
    if (prev && next && metres(prev, p) < SPIKE_M && metres(p, next) < SPIKE_M && turn(prev, p, next) > DOUBLE_BACK_DEG) continue;
    out.push(p);
  }
  return out;
}

/**
 * Today's solid line, drawn along the usual path wherever the bus is on it.
 *
 * Raw fixes wander 10 to 30 m either side of the road and arrive 10 to 30 s
 * apart, so joined up as they come they zigzag across kerbs and cut every
 * corner through the gardens. The usual path is the road as earlier trips
 * pooled it (combineTraces), so each fix is placed on it instead, the path's
 * own corners filling in between one fix and the next. One or two fixes off
 * the path in a row are GPS noise (a school's bus loop scatters a few across
 * the campus): the line keeps to the path through them, to the next fix on
 * it. DETOUR_FIXES or more in a row are a detour, drawn where they were
 * reported. The line still ends at the newest fix, which is where the marker
 * and the dashed road ahead start.
 *
 * Fixes are placed in order and only forward, as in combineTraces, from
 * where the trip joins the path and on the pass heading the way the bus came,
 * so a street driven twice keeps both passes, and GPS wander while the bus
 * stands still never draws it backing up.
 */
/**
 * This many fixes in a row off the usual path are a detour; fewer are GPS
 * noise. Fixes come 10 to 30 s apart, so three in a row is 30 s to a minute and
 * a half off the road, longer than a stray reading lasts and as short as a real
 * turn down another street.
 */
export const DETOUR_FIXES = 3;

export function alongUsualPath(trace: LngLat[], usual: LngLat[] | null): LngLat[] {
  // With no usual path to follow (the first trips of a route), today's own
  // fixes are the line, and they wander as much: smoothed like the usual
  // path is (#1510). On the usual path the line is that path, already smooth.
  if (!usual || usual.length < 2) return smoothPath(trace);
  return onUsualPath(trace, usual);
}

function onUsualPath(trace: LngLat[], usual: LngLat[] | null): LngLat[] {
  if (!usual || usual.length < 2 || trace.length < 2) return trace;
  const cum = [0];
  for (let i = 1; i < usual.length; i++) cum.push(cum[i - 1]! + metres(usual[i - 1]!, usual[i]!));
  const at = (seg: number, along: number): LngLat => {
    const a = usual[seg]!, b = usual[seg + 1]!;
    const len = cum[seg + 1]! - cum[seg]!;
    const t = len > 0 ? (along - cum[seg]!) / len : 0;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };

  const out: LngLat[] = [];
  // Where the line last met the path; null while it is off it.
  let last: Placed | null = null;
  // Where to search from, kept through a detour so the bus rejoins further on.
  // Fixes before the trace joins the path are off it, wherever they lie.
  const join = joinAt(usual, cum, trace);
  let from = join?.seg ?? 0;
  // The fixes off the path since the last one on it.
  let off: LngLat[] = [];
  for (const [i, p] of trace.entries()) {
    const placed: Placed | null = !join || i < join.fix
      ? null
      // The joining fix on the pass it joins; after a detour, anywhere further on.
      : i === join.fix ? place(usual, cum, p, from, 0)
        : place(usual, cum, p, from, last ? SEARCH_AHEAD_M : Infinity, cameAt(trace, i));
    if (!placed || placed.m > OFF_REFERENCE_M) {
      off.push(p);
      // Held back until there are enough to be a detour, then drawn as reported.
      if (off.length >= DETOUR_FIXES) {
        out.push(...(off.length === DETOUR_FIXES ? off : [p]));
        last = null;
      }
      continue;
    }
    off = [];
    if (last && placed.along <= last.along) continue;
    // Following the path from the last place: its corners, then this fix's place.
    if (last) for (let i = last.seg + 1; i <= placed.seg; i++) out.push(usual[i]!);
    out.push(at(placed.seg, placed.along));
    last = placed;
    from = placed.seg;
  }
  const newest = trace[trace.length - 1]!;
  const end = out[out.length - 1];
  if (!end || end[0] !== newest[0] || end[1] !== newest[1]) out.push(newest);
  return out;
}
