// How far a closed shape drawn on a face is from the face's edges: straight across along the sketch's X and along its
// Y, to the nearest edge each way. The sizes a hole has from the edges, for a pocket or a boss drawn in a sketch.
//
// Each gap is the shortest stretch of empty face between the shape and an edge, measured along the axis: from every
// point of the shape where the gap can be least (its corners, a round shape's furthest point that way) straight out
// to the first edge it meets, and back from every corner of the edges to the shape (an edge's corner can stick out
// between two corners of the shape). A curved edge is met where it really is, not on a few straight pieces of it.
// A shape with a centre (a circle, a rectangle, a polygon, an ellipse) is measured from its centre instead, as a hole
// is: straight out from it to the first edge each way.
//
// In a sketch with no face under it, the edges are those of the smallest closed shape (or loop of curves) of the
// sketch drawn round it (see enclosing).

import type { SketchEntity, Vec2 } from "../doc/types";
import { closestOnPrim, entityPrims, evalPrim, pointInPoly, polyArea, type Prim } from "./curves";
import { arrangement } from "./regions";

export interface EdgeGap {
  /** The point of the shape the gap starts at, and the point of the edge it ends at. */
  from: Vec2;
  to: Vec2;
  d: number;
  /** Measured along X (0) or Y (1), towards + (1) or - (-1). */
  axis: 0 | 1;
  sign: 1 | -1;
  /** The face's edge it ends on (its curve's id), and that edge's ends when it is straight. */
  edge?: string;
  line?: [Vec2, Vec2];
}

const TAU = Math.PI * 2;

/** A shape with an inside: what can stand on a face and have sizes from its edges. */
export function closedShape(e: SketchEntity): boolean {
  switch (e.kind) {
    case "rect":
    case "polygon":
    case "circle":
      return true;
    case "ellipse":
      return e.sweep === undefined;
    case "polyline":
      return e.closed && e.points.length > 2;
    case "spline":
      return e.closed && e.points.length > 2;
    default:
      return false;
  }
}

/** The point a shape's gaps are measured from: its centre, for the shapes that have one; null: its nearest points. */
export function gapCentre(e: SketchEntity): Vec2 | null {
  if (e.kind === "rect" || e.kind === "polygon" || e.kind === "circle") return e.center;
  if (e.kind === "ellipse" && e.sweep === undefined) return e.center;
  return null;
}

/** Where along a round piece an angle is (0…1), or null: not on it. */
function along(p: { a0: number; sweep: number }, ang: number): number | null {
  if (Math.abs(p.sweep) >= TAU - 1e-12) return (((ang - p.a0) % TAU) + TAU) % TAU / TAU;
  let d = ang - p.a0;
  if (p.sweep > 0) d = ((d % TAU) + TAU) % TAU;
  else d = -((((-d) % TAU) + TAU) % TAU);
  const t = d / p.sweep;
  return t >= -1e-9 && t <= 1 + 1e-9 ? Math.min(1, Math.max(0, t)) : null;
}

/** The points of a piece a gap can be least at, and enough along it to stand for it. */
function keyPoints(p: Prim): Vec2[] {
  switch (p.t) {
    case "line":
      return [p.a, p.b];
    case "circle": {
      const out = [evalPrim(p, 0), evalPrim(p, 1)];
      for (let k = 0; k < 4; k++) {
        const t = along(p, (k * Math.PI) / 2);
        if (t !== null) out.push(evalPrim(p, t));
      }
      return out;
    }
    case "ellipse": {
      const out = [evalPrim(p, 0), evalPrim(p, 1)];
      const c = Math.cos(p.rot);
      const s = Math.sin(p.rot);
      // Furthest along X: d/dang (rx cos ang c - ry sin ang s) = 0; along Y: (rx cos ang s + ry sin ang c).
      for (const base of [Math.atan2(-p.ry * s, p.rx * c), Math.atan2(p.ry * c, p.rx * s)]) {
        for (const ang of [base, base + Math.PI]) {
          const t = along(p, ang);
          if (t !== null) out.push(evalPrim(p, t));
        }
      }
      return out;
    }
    case "spline":
      return p.pts;
  }
}

/** The straight pieces a piece is met on (a line itself; an ellipse or a spline in short chords). */
function chords(p: Prim): [Vec2, Vec2][] {
  if (p.t === "line") return [[p.a, p.b]];
  const pts = p.t === "spline" ? p.pts : Array.from({ length: 97 }, (_, i) => evalPrim(p, i / 96));
  const out: [Vec2, Vec2][] = [];
  for (let i = 0; i + 1 < pts.length; i++) out.push([pts[i], pts[i + 1]]);
  if (p.t === "spline" && p.closed && pts.length > 2) out.push([pts[pts.length - 1], pts[0]]);
  return out;
}

/**
 * How far from q, going along `axis` in `sign`'s direction, the first of these pieces is met; null: none is met that
 * way. What q itself is on is not met (a shape touching an edge: see gapAlong).
 */
function ray(q: Vec2, axis: 0 | 1, sign: 1 | -1, prims: Prim[]): number | null {
  return rayHit(q, axis, sign, prims)?.t ?? null;
}

/** That, and which piece it meets. */
function rayHit(q: Vec2, axis: 0 | 1, sign: 1 | -1, prims: Prim[]): { t: number; p: Prim } | null {
  const o = 1 - axis;
  const tol = 1e-9;
  let best: { t: number; p: Prim } | null = null;
  let p!: Prim;
  const hit = (along: number) => {
    const t = (along - q[axis]) * sign;
    if (t > tol * Math.max(1, Math.abs(q[axis])) && (best === null || t < best.t)) best = { t, p };
  };
  for (p of prims) {
    if (p.t === "circle") {
      const h = q[o] - p.c[o];
      const r2 = p.r * p.r - h * h;
      if (r2 < 0) continue;
      const w = Math.sqrt(r2);
      for (const x of [p.c[axis] - w, p.c[axis] + w]) {
        const pt: Vec2 = axis === 0 ? [x, q[1]] : [q[0], x];
        if (along(p, Math.atan2(pt[1] - p.c[1], pt[0] - p.c[0])) !== null) hit(x);
      }
      continue;
    }
    for (const [a, b] of chords(p)) {
      const lo = Math.min(a[o], b[o]);
      const hi = Math.max(a[o], b[o]);
      if (q[o] < lo - tol || q[o] > hi + tol) continue;
      const span = b[o] - a[o];
      // (Lying along the ray: met at its nearer end.)
      if (Math.abs(span) < 1e-12) {
        hit(sign > 0 ? Math.min(a[axis], b[axis]) : Math.max(a[axis], b[axis]));
        continue;
      }
      const s = (q[o] - a[o]) / span;
      hit(a[axis] + (b[axis] - a[axis]) * s);
    }
  }
  return best;
}

/** How far q is from a piece (straight and round ones worked out, the others looked for along them). */
function distTo(p: Prim, q: Vec2): number {
  if (p.t === "line") {
    const d: Vec2 = [p.b[0] - p.a[0], p.b[1] - p.a[1]];
    const L2 = d[0] * d[0] + d[1] * d[1];
    const t = L2 > 0 ? Math.max(0, Math.min(1, ((q[0] - p.a[0]) * d[0] + (q[1] - p.a[1]) * d[1]) / L2)) : 0;
    return Math.hypot(q[0] - p.a[0] - d[0] * t, q[1] - p.a[1] - d[1] * t);
  }
  if (p.t === "circle") {
    if (along(p, Math.atan2(q[1] - p.c[1], q[0] - p.c[0])) !== null) return Math.abs(Math.hypot(q[0] - p.c[0], q[1] - p.c[1]) - p.r);
    const [a, b] = [evalPrim(p, 0), evalPrim(p, 1)];
    return Math.min(Math.hypot(q[0] - a[0], q[1] - a[1]), Math.hypot(q[0] - b[0], q[1] - b[1]));
  }
  return closestOnPrim(p, q).d;
}

/** Inside the face: crosses its edges an odd number of times going +X (or lies on one). */
function inside(q: Vec2, prims: Prim[], size: number): boolean {
  let n = 0;
  // (A little off the point's own line: a ray through a corner of the edges would count it twice.)
  const y = q[1] + size * 1.234567e-7;
  for (const p of prims) {
    if (p.t === "circle") {
      const h = y - p.c[1];
      const r2 = p.r * p.r - h * h;
      if (r2 <= 0) continue;
      const w = Math.sqrt(r2);
      for (const x of [p.c[0] - w, p.c[0] + w]) if (x > q[0] && along(p, Math.atan2(h, x - p.c[0])) !== null) n++;
      continue;
    }
    for (const [a, b] of chords(p)) {
      if (a[1] > y === b[1] > y) continue;
      const x = a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]);
      if (x > q[0]) n++;
    }
  }
  return n % 2 === 1;
}

/** The gap between the shape and the face's edges one way along an axis; null: no edge that way. */
function gapAlong(shape: Prim[], edges: Prim[], axis: 0 | 1, sign: 1 | -1, size: number, centre: Vec2 | null = null): EdgeGap | null {
  if (centre) return fromCentre(centre, edges, axis, sign);
  // Touching an edge, the face ending just past it that way: a gap of 0 (not the edge past the face beyond it).
  const tol = size * 1e-7;
  for (const p of shape)
    for (const q of keyPoints(p)) {
      const on = edges.find((e) => distTo(e, q) < tol);
      if (!on) continue;
      const past: Vec2 = [q[0], q[1]];
      past[axis] += sign * size * 1e-5;
      if (!inside(past, edges, size)) return { from: q, to: q, d: 0, axis, sign, edge: on.src, ...(on.t === "line" ? { line: [on.a, on.b] as [Vec2, Vec2] } : {}) };
    }
  let best: EdgeGap | null = null;
  const take = (from: Vec2) => {
    const h = rayHit(from, axis, sign, edges);
    if (!h || (best && h.t >= best.d)) return;
    const to: Vec2 = [from[0], from[1]];
    to[axis] += h.t * sign;
    best = { from, to, d: h.t, axis, sign, edge: h.p.src, ...(h.p.t === "line" ? { line: [h.p.a, h.p.b] as [Vec2, Vec2] } : {}) };
  };
  for (const p of shape) for (const q of keyPoints(p)) take(q);
  // From each corner of the edges back to the shape: where it meets it, out again to the first edge (the corner
  // itself, unless another edge is in between).
  for (const p of edges)
    for (const q of keyPoints(p)) {
      const t = ray(q, axis, (-sign) as 1 | -1, shape);
      if (t === null) continue;
      const at: Vec2 = [q[0], q[1]];
      at[axis] -= t * sign;
      take(at);
    }
  return best;
}

/** From a shape's centre straight out to the first edge that way. */
function fromCentre(c: Vec2, edges: Prim[], axis: 0 | 1, sign: 1 | -1): EdgeGap | null {
  const h = rayHit(c, axis, sign, edges);
  if (!h) return null;
  const to: Vec2 = [c[0], c[1]];
  to[axis] += h.t * sign;
  return { from: [c[0], c[1]], to, d: h.t, axis, sign, edge: h.p.src, ...(h.p.t === "line" ? { line: [h.p.a, h.p.b] as [Vec2, Vec2] } : {}) };
}

/**
 * The shape's gaps to the face's edges: the nearer one along X and the nearer one along Y. Null: the shape is not a
 * closed one, or not wholly inside the face.
 */
export function edgeGaps(shape: SketchEntity, outline: SketchEntity[]): [EdgeGap | null, EdgeGap | null] | null {
  if (!closedShape(shape) || !outline.length) return null;
  const mine = entityPrims(shape);
  const all = outline.flatMap(entityPrims);
  if (!mine.length || !all.length) return null;
  const pts = all.flatMap(keyPoints);
  const size = Math.max(1e-9, ...pts.map((q) => Math.abs(q[0])), ...pts.map((q) => Math.abs(q[1])));
  // Wholly on the face: every point it can be least at, and the middle of each of its pieces.
  const own = mine.flatMap(keyPoints);
  // (On an edge counts: a shape drawn up against one has a gap of 0 there.)
  const tol = size * 1e-7;
  const on = (q: Vec2, ps: Prim[]) => ps.some((p) => distTo(p, q) < tol);
  const onFace = (q: Vec2) => inside(q, all, size) || on(q, all);
  if (!own.every(onFace)) return null;
  for (const p of mine) {
    for (const [a, b] of chords(p)) {
      const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (!onFace(m)) return null;
    }
  }
  // A hole of the face the shape is drawn round (a pocket round it) is no edge it has a gap to; one it lies across
  // means it is not wholly on the face.
  const edges: Prim[] = [];
  for (const p of all) {
    const at = [...keyPoints(p), ...chords(p).map(([a, b]): Vec2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])];
    const n = at.filter((q) => inside(q, mine, size) && !on(q, mine)).length;
    if (n === 0) edges.push(p);
    else if (n < at.length) return null;
  }
  if (!edges.length) return null;
  const nearer = (axis: 0 | 1): EdgeGap | null => {
    const plus = gapAlong(mine, edges, axis, 1, size, gapCentre(shape));
    const minus = gapAlong(mine, edges, axis, -1, size, gapCentre(shape));
    if (!plus || !minus) return plus ?? minus;
    return minus.d < plus.d - 1e-9 ? minus : plus;
  };
  return [nearer(0), nearer(1)];
}

/**
 * In a sketch with no face under it: the curves of the smallest closed shape (or loop of curves) of the sketch the
 * shape lies wholly inside, what its gaps are measured to. Null: none round it. Construction curves are not shapes.
 */
export function enclosing(shape: SketchEntity, entities: SketchEntity[]): SketchEntity[] | null {
  if (!closedShape(shape)) return null;
  const others = entities.filter((e) => e.id !== shape.id && !e.construction);
  const at = entityPrims(shape).flatMap(keyPoints)[0];
  if (!others.length || !at) return null;
  const arr = arrangement(others);
  const round = arr.regions
    .filter((r) => pointInPoly(at, r.outer.poly))
    .map((r) => ({ r, area: Math.abs(polyArea(r.outer.poly)) }))
    .sort((a, b) => a.area - b.area);
  for (const { r } of round) {
    const ids = new Set(r.outer.pieces.map((p) => arr.prims[arr.pieces[p.piece].prim].src));
    const outline = others.filter((e) => ids.has(e.id));
    if (edgeGaps(shape, outline)) return outline;
  }
  return null;
}

/** That one gap again, measured the same way (after the shape moved). */
export function gapThatWay(shape: SketchEntity, outline: SketchEntity[], axis: 0 | 1, sign: 1 | -1): number | null {
  const edges = outline.flatMap(entityPrims);
  const pts = edges.flatMap(keyPoints);
  const size = Math.max(1e-9, ...pts.map((q) => Math.abs(q[0])), ...pts.map((q) => Math.abs(q[1])));
  return gapAlong(entityPrims(shape), edges, axis, sign, size, gapCentre(shape))?.d ?? null;
}
