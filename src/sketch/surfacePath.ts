// The shortest way over a body's surface between two places on it (3D Sketch: the line goes on from where the
// finger was lifted to where it comes down again, over the faces - not through the body).
//
// On the body's display mesh: the triangles welded where faces meet, a search over their corners and a few points
// along each side for the strip of triangles the way goes through, then that strip laid out flat and the
// straightest line through it (the funnel) - the shortest way within the strip, on the triangles exactly.

import type { Vec3 } from "../doc/types";

/** A body's display mesh (as the view has it): corners, and three of them for each triangle. */
export interface MeshLike {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
}

/** A place on the surface: the point, and the triangle it is in (its number in the mesh's indices / 3). */
export interface SurfacePoint {
  p: Vec3;
  tri: number;
}

/** The mesh with its corners welded where faces meet, and which triangles share each side and corner. */
interface Welded {
  pos: Float64Array;
  /** Three welded corners for each triangle. */
  tris: Int32Array;
  /** Each triangle's three sides (side numbers), side k from corner k to corner k + 1. */
  triSides: Int32Array;
  /** Each side's two corners. */
  sideEnds: Int32Array;
  /** The triangles on each side (one or two; more where the mesh isn't a plain surface). */
  sideTris: number[][];
  /** The triangles round each corner. */
  cornerTris: number[][];
  /** How many points along each side (beside its corners) the search goes through, and where the first is numbered. */
  sideSteps: Int32Array;
  sideFirst: Int32Array;
  nodes: number;
  size: number;
}

const cache = new WeakMap<object, Welded>();

function weld(mesh: MeshLike): Welded {
  const hit = cache.get(mesh as object);
  if (hit) return hit;
  const P = mesh.positions;
  const I = mesh.indices;
  let lo = [Infinity, Infinity, Infinity];
  let hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3)
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k], P[i + k]);
      hi[k] = Math.max(hi[k], P[i + k]);
    }
  if (!P.length) (lo = [0, 0, 0]), (hi = [0, 0, 0]);
  const size = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
  // Corners closer than this are one (the faces' meshes meet at the same points along their shared edges).
  const q = size * 1e-6;
  const key = (i: number) => `${Math.round(P[i] / q)},${Math.round(P[i + 1] / q)},${Math.round(P[i + 2] / q)}`;
  const ids = new Map<string, number>();
  const remap = new Int32Array(P.length / 3);
  const pos: number[] = [];
  for (let v = 0; v < P.length / 3; v++) {
    const k = key(v * 3);
    let id = ids.get(k);
    if (id === undefined) {
      id = pos.length / 3;
      ids.set(k, id);
      pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
    }
    remap[v] = id;
  }
  const nT = Math.floor(I.length / 3);
  const tris = new Int32Array(nT * 3);
  for (let i = 0; i < nT * 3; i++) tris[i] = remap[I[i]];
  const sideOf = new Map<string, number>();
  const sideEnds: number[] = [];
  const sideTris: number[][] = [];
  const triSides = new Int32Array(nT * 3);
  const cornerTris: number[][] = Array.from({ length: pos.length / 3 }, () => []);
  for (let t = 0; t < nT; t++) {
    for (let k = 0; k < 3; k++) {
      const a = tris[t * 3 + k];
      const b = tris[t * 3 + ((k + 1) % 3)];
      const sk = a < b ? `${a},${b}` : `${b},${a}`;
      let s = sideOf.get(sk);
      if (s === undefined) {
        s = sideTris.length;
        sideOf.set(sk, s);
        sideEnds.push(Math.min(a, b), Math.max(a, b));
        sideTris.push([]);
      }
      sideTris[s].push(t);
      triSides[t * 3 + k] = s;
      cornerTris[a].push(t);
    }
  }
  // Points along each side: about one for every 1/150 of the body's size, at most four.
  const nS = sideTris.length;
  const sideSteps = new Int32Array(nS);
  const sideFirst = new Int32Array(nS);
  let nodes = pos.length / 3;
  const spacing = size / 150;
  for (let s = 0; s < nS; s++) {
    const a = sideEnds[s * 2] * 3;
    const b = sideEnds[s * 2 + 1] * 3;
    const L = Math.hypot(pos[a] - pos[b], pos[a + 1] - pos[b + 1], pos[a + 2] - pos[b + 2]);
    sideSteps[s] = Math.min(4, Math.max(0, Math.floor(L / spacing)));
    sideFirst[s] = nodes;
    nodes += sideSteps[s];
  }
  const w: Welded = { pos: Float64Array.from(pos), tris, triSides, sideEnds: Int32Array.from(sideEnds), sideTris, cornerTris, sideSteps, sideFirst, nodes, size };
  cache.set(mesh as object, w);
  return w;
}

const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dist3 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const lerp3 = (a: Vec3, b: Vec3, t: number): Vec3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

function corner(w: Welded, v: number): Vec3 {
  return [w.pos[v * 3], w.pos[v * 3 + 1], w.pos[v * 3 + 2]];
}

/** Where a search node is: a corner, or a point along a side. */
function nodeAt(w: Welded, n: number): Vec3 {
  const V = w.pos.length / 3;
  if (n < V) return corner(w, n);
  // (Which side: the last one whose first point is at or before n.)
  const s = sideOfNode(w, n);
  const j = n - w.sideFirst[s] + 1;
  return lerp3(corner(w, w.sideEnds[s * 2]), corner(w, w.sideEnds[s * 2 + 1]), j / (w.sideSteps[s] + 1));
}

/** The search nodes on a triangle's rim: its corners and the points along its sides. */
function rim(w: Welded, t: number): number[] {
  const out = [w.tris[t * 3], w.tris[t * 3 + 1], w.tris[t * 3 + 2]];
  for (let k = 0; k < 3; k++) {
    const s = w.triSides[t * 3 + k];
    for (let j = 0; j < w.sideSteps[s]; j++) out.push(w.sideFirst[s] + j);
  }
  return out;
}

/** The triangles a node is on. */
function trisOf(w: Welded, n: number): number[] {
  const V = w.pos.length / 3;
  if (n < V) return w.cornerTris[n];
  return w.sideTris[sideOfNode(w, n)];
}

/**
 * The side a point along a side is on: the last whose first point is at or before it. (Sides with none share their
 * number with the next that has some, which comes last of them.)
 */
function sideOfNode(w: Welded, n: number): number {
  let lo = 0;
  let hi = w.sideFirst.length - 1;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (w.sideFirst[m] <= n) lo = m;
    else hi = m - 1;
  }
  return lo;
}

/** A small binary heap of (cost, node). */
class Heap {
  private k: number[] = [];
  private v: number[] = [];
  get size(): number {
    return this.k.length;
  }
  push(cost: number, node: number): void {
    const { k, v } = this;
    k.push(cost);
    v.push(node);
    let i = k.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (k[p] <= k[i]) break;
      [k[p], k[i]] = [k[i], k[p]];
      [v[p], v[i]] = [v[i], v[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const { k, v } = this;
    const top: [number, number] = [k[0], v[0]];
    const lk = k.pop()!;
    const lv = v.pop()!;
    if (k.length) {
      k[0] = lk;
      v[0] = lv;
      let i = 0;
      for (;;) {
        const a = i * 2 + 1;
        const b = a + 1;
        let m = i;
        if (a < k.length && k[a] < k[m]) m = a;
        if (b < k.length && k[b] < k[m]) m = b;
        if (m === i) break;
        [k[m], k[i]] = [k[i], k[m]];
        [v[m], v[i]] = [v[i], v[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * The shortest way over the surface from a to b: points on the mesh's triangles, a first and b last (a straight
 * line between two points on one triangle). Null when the two are on parts of the mesh that don't join.
 */
export function surfacePath(mesh: MeshLike, a: SurfacePoint, b: SurfacePoint): Vec3[] | null {
  const w = weld(mesh);
  const nT = w.tris.length / 3;
  if (!(a.tri >= 0 && a.tri < nT && b.tri >= 0 && b.tri < nT)) return null;
  if (a.tri === b.tri) return [a.p, b.p];
  // A* over the corners and side points; the start and the end are nodes of their own (numbered past the rest).
  const S = w.nodes;
  const G = w.nodes + 1;
  const at = (n: number): Vec3 => (n === S ? a.p : n === G ? b.p : nodeAt(w, n));
  const cost = new Map<number, number>([[S, 0]]);
  const prev = new Map<number, { from: number; tri: number }>();
  const done = new Set<number>();
  const heap = new Heap();
  heap.push(dist3(a.p, b.p), S);
  // (A body many times the size of the way: the search gives up after this many nodes rather than freeze.)
  const LIMIT = 400000;
  let found = false;
  while (heap.size && done.size < LIMIT) {
    const [, n] = heap.pop();
    if (done.has(n)) continue;
    done.add(n);
    if (n === G) {
      found = true;
      break;
    }
    const here = at(n);
    const g = cost.get(n)!;
    const tris = n === S ? [a.tri] : trisOf(w, n);
    for (const t of tris) {
      const next = rim(w, t);
      if (t === b.tri) next.push(G);
      for (const m of next) {
        if (m === n || done.has(m)) continue;
        const c = g + dist3(here, at(m));
        if (c < (cost.get(m) ?? Infinity)) {
          cost.set(m, c);
          prev.set(m, { from: n, tri: t });
          heap.push(c + dist3(at(m), b.p), m);
        }
      }
    }
  }
  if (!found) return null;
  // The triangles the way went through, in order.
  const links: { from: number; to: number; tri: number }[] = [];
  for (let n = G; n !== S; ) {
    const p = prev.get(n)!;
    links.push({ from: p.from, to: n, tri: p.tri });
    n = p.from;
  }
  links.reverse();
  const nodePath = [a.p, ...links.map((l) => at(l.to))];
  const strip = corridor(w, links, a.tri, b.tri);
  if (!strip) return nodePath;
  return funnel(w, strip, a.p, b.p) ?? nodePath;
}

/** The corner two triangles share, or -1. */
function sharedCorner(w: Welded, t: number, u: number): number {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (w.tris[t * 3 + i] === w.tris[u * 3 + j]) return w.tris[t * 3 + i];
  return -1;
}

/** The side two triangles share, or -1. */
function sharedSide(w: Welded, t: number, u: number): number {
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (w.triSides[t * 3 + i] === w.triSides[u * 3 + j]) return w.triSides[t * 3 + i];
  return -1;
}

/** The triangle across side s from t (-1: none, or more than one). */
function across(w: Welded, t: number, s: number): number {
  const ts = w.sideTris[s];
  if (ts.length !== 2) return -1;
  return ts[0] === t ? ts[1] : ts[0];
}

/** From triangle t to u round their shared corner v, the shorter way: the triangles between (u last, t not in). */
function round(w: Welded, t: number, u: number, v: number): number[] | null {
  const ways: number[][] = [];
  for (let k = 0; k < 3; k++) {
    // The two sides of t at v: each way round starts across one of them.
    const s = w.triSides[t * 3 + k];
    if (w.sideEnds[s * 2] !== v && w.sideEnds[s * 2 + 1] !== v) continue;
    const way: number[] = [];
    let cur = t;
    let side = s;
    for (let guard = 0; guard < 64; guard++) {
      const nx = across(w, cur, side);
      if (nx < 0) break;
      way.push(nx);
      if (nx === u) {
        ways.push(way);
        break;
      }
      // On round v: the other side of nx at v.
      let other = -1;
      for (let j = 0; j < 3; j++) {
        const o = w.triSides[nx * 3 + j];
        if (o !== side && (w.sideEnds[o * 2] === v || w.sideEnds[o * 2 + 1] === v)) other = o;
      }
      if (other < 0) break;
      cur = nx;
      side = other;
    }
  }
  if (!ways.length) return null;
  return ways.sort((x, y) => x.length - y.length)[0];
}

/** The strip of triangles, each sharing a side with the one before, that the found way goes through. */
function corridor(w: Welded, links: { from: number; to: number; tri: number }[], ta: number, tb: number): number[] | null {
  const out = [ta];
  const V = w.pos.length / 3;
  for (const l of links) {
    const last = out[out.length - 1];
    const t = l.tri;
    if (t === last) continue;
    if (sharedSide(w, last, t) >= 0) {
      out.push(t);
      continue;
    }
    const v = l.from < V ? l.from : sharedCorner(w, last, t);
    if (v < 0) return null;
    const way = round(w, last, t, v);
    if (!way) return null;
    out.push(...way);
  }
  if (out[out.length - 1] !== tb) {
    const last = out[out.length - 1];
    if (sharedSide(w, last, tb) >= 0) out.push(tb);
    else {
      const v = sharedCorner(w, last, tb);
      const way = v >= 0 ? round(w, last, tb, v) : null;
      if (!way) return null;
      out.push(...way);
    }
  }
  // A triangle gone through twice: the loop between cut out.
  for (let i = 0; i < out.length; i++) {
    const j = out.lastIndexOf(out[i]);
    if (j > i) out.splice(i + 1, j - i);
  }
  return out;
}

type V2 = [number, number];
const cross2 = (o: V2, a: V2, b: V2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/**
 * The straightest line through the strip, laid out flat (each triangle turned about the side it shares with the one
 * before): where it crosses each shared side, back on the mesh. Null if the strip can't be laid out.
 */
function funnel(w: Welded, strip: number[], a: Vec3, b: Vec3): Vec3[] | null {
  const t0 = strip[0];
  const [i0, i1, i2] = [w.tris[t0 * 3], w.tris[t0 * 3 + 1], w.tris[t0 * 3 + 2]];
  const P0 = corner(w, i0);
  const P1 = corner(w, i1);
  const P2 = corner(w, i2);
  const d01 = dist3(P0, P1);
  if (!(d01 > 0)) return null;
  const place = (p: V2, q: V2, dp: number, dq: number, awayFrom: V2 | null): V2 | null => {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (!(d > 0)) return null;
    const ax = (dp * dp - dq * dq + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, dp * dp - ax * ax));
    const ux = (q[0] - p[0]) / d;
    const uy = (q[1] - p[1]) / d;
    const base: V2 = [p[0] + ux * ax, p[1] + uy * ax];
    const r1: V2 = [base[0] - uy * h, base[1] + ux * h];
    const r2: V2 = [base[0] + uy * h, base[1] - ux * h];
    if (!awayFrom) return r1;
    return Math.sign(cross2(p, q, r1)) !== Math.sign(cross2(p, q, awayFrom)) ? r1 : r2;
  };
  // Per step of the strip, its three corners' flat places (a corner can come back in another place further on).
  const layout: Map<number, V2>[] = [];
  {
    const m = new Map<number, V2>();
    m.set(i0, [0, 0]);
    m.set(i1, [d01, 0]);
    const c = place([0, 0], [d01, 0], dist3(P0, P2), dist3(P1, P2), null);
    if (!c) return null;
    m.set(i2, c);
    layout.push(m);
  }
  const portals: { l: V2; r: V2; lv: number; rv: number }[] = [];
  for (let i = 1; i < strip.length; i++) {
    const t = strip[i - 1];
    const u = strip[i];
    const s = sharedSide(w, t, u);
    if (s < 0) return null;
    const p = w.sideEnds[s * 2];
    const q = w.sideEnds[s * 2 + 1];
    const before = layout[i - 1];
    const fp = before.get(p);
    const fq = before.get(q);
    let behind = -1;
    for (let k = 0; k < 3; k++) if (w.tris[t * 3 + k] !== p && w.tris[t * 3 + k] !== q) behind = w.tris[t * 3 + k];
    let ahead = -1;
    for (let k = 0; k < 3; k++) if (w.tris[u * 3 + k] !== p && w.tris[u * 3 + k] !== q) ahead = w.tris[u * 3 + k];
    if (!fp || !fq || behind < 0 || ahead < 0) return null;
    const fBehind = before.get(behind)!;
    const fr = place(fp, fq, dist3(corner(w, p), corner(w, ahead)), dist3(corner(w, q), corner(w, ahead)), fBehind);
    if (!fr) return null;
    const m = new Map<number, V2>([[p, fp], [q, fq], [ahead, fr]]);
    layout.push(m);
    // Left and right, going from the triangle behind across the side.
    const mid: V2 = [(fp[0] + fq[0]) / 2, (fp[1] + fq[1]) / 2];
    const pLeft = cross2(fBehind, mid, fp) > 0;
    portals.push(pLeft ? { l: fp, r: fq, lv: p, rv: q } : { l: fq, r: fp, lv: q, rv: p });
  }
  // Where a and b are, flat: by their place in their own triangles.
  const flatOf = (pt: Vec3, t: number, m: Map<number, V2>): V2 => {
    const A = corner(w, w.tris[t * 3]);
    const B = corner(w, w.tris[t * 3 + 1]);
    const C = corner(w, w.tris[t * 3 + 2]);
    const [u, v, x] = bary(pt, A, B, C);
    const fa = m.get(w.tris[t * 3])!;
    const fb = m.get(w.tris[t * 3 + 1])!;
    const fc = m.get(w.tris[t * 3 + 2])!;
    return [fa[0] * u + fb[0] * v + fc[0] * x, fa[1] * u + fb[1] * v + fc[1] * x];
  };
  const fa = flatOf(a, strip[0], layout[0]);
  const fb = flatOf(b, strip[strip.length - 1], layout[layout.length - 1]);
  // The funnel (as in the "simple stupid funnel"): the apex, and the narrowest left and right seen from it.
  type Portal = { l: V2; r: V2; lv: number; rv: number };
  const all: Portal[] = [{ l: fa, r: fa, lv: -1, rv: -1 }, ...portals, { l: fb, r: fb, lv: -2, rv: -2 }];
  const apexes: { at: V2; v: number; i: number }[] = [{ at: fa, v: -1, i: 0 }];
  let apex = fa;
  let left = fa;
  let right = fa;
  let ai = 0;
  let li = 0;
  let ri = 0;
  const same = (x: V2, y: V2) => Math.abs(x[0] - y[0]) < 1e-12 && Math.abs(x[1] - y[1]) < 1e-12;
  for (let i = 1; i < all.length; i++) {
    const pl = all[i].l;
    const pr = all[i].r;
    // The right side narrows (it can't cross over the left).
    if (cross2(apex, right, pr) >= 0) {
      if (same(apex, right) || cross2(apex, left, pr) < 0) {
        right = pr;
        ri = i;
      } else {
        apexes.push({ at: left, v: all[li].lv, i: li });
        apex = left;
        ai = li;
        right = apex;
        ri = ai;
        i = ai;
        continue;
      }
    }
    if (cross2(apex, left, pl) <= 0) {
      if (same(apex, left) || cross2(apex, right, pl) > 0) {
        left = pl;
        li = i;
      } else {
        apexes.push({ at: right, v: all[ri].rv, i: ri });
        apex = right;
        ai = ri;
        left = apex;
        li = ai;
        i = ai;
        continue;
      }
    }
  }
  apexes.push({ at: fb, v: -2, i: all.length - 1 });
  // Back on the mesh: each apex, and where each straight piece between two crosses the sides in between.
  const out: Vec3[] = [a];
  for (let k = 1; k < apexes.length; k++) {
    const A = apexes[k - 1];
    const Bx = apexes[k];
    for (let i = A.i + 1; i < Bx.i; i++) {
      const pt = all[i];
      const t = crossAt(A.at, Bx.at, pt.l, pt.r);
      out.push(lerp3(corner(w, pt.lv), corner(w, pt.rv), t));
    }
    out.push(Bx.v === -2 ? b : corner(w, Bx.v));
  }
  // (Points that came out on top of each other: one.)
  return out.filter((p, i) => i === 0 || dist3(p, out[i - 1]) > w.size * 1e-9);
}

/** Where the segment a-b crosses the side l-r, as a share of the way from l to r (kept on the side). */
function crossAt(a: V2, b: V2, l: V2, r: V2): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const ex = r[0] - l[0];
  const ey = r[1] - l[1];
  const den = dx * ey - dy * ex;
  if (Math.abs(den) < 1e-18) return 0.5;
  const t = ((l[0] - a[0]) * dy - (l[1] - a[1]) * dx) / den;
  return Math.max(0, Math.min(1, t));
}

/** Barycentric weights of p (projected) in the triangle A B C. */
function bary(p: Vec3, A: Vec3, B: Vec3, C: Vec3): [number, number, number] {
  const v0 = sub3(B, A);
  const v1 = sub3(C, A);
  const v2 = sub3(p, A);
  const d00 = v0[0] * v0[0] + v0[1] * v0[1] + v0[2] * v0[2];
  const d01 = v0[0] * v1[0] + v0[1] * v1[1] + v0[2] * v1[2];
  const d11 = v1[0] * v1[0] + v1[1] * v1[1] + v1[2] * v1[2];
  const d20 = v2[0] * v0[0] + v2[1] * v0[1] + v2[2] * v0[2];
  const d21 = v2[0] * v1[0] + v2[1] * v1[1] + v2[2] * v1[2];
  const den = d00 * d11 - d01 * d01;
  if (Math.abs(den) < 1e-30) return [1 / 3, 1 / 3, 1 / 3];
  const v = (d11 * d20 - d01 * d21) / den;
  const x = (d00 * d21 - d01 * d20) / den;
  return [1 - v - x, v, x];
}

/** The triangle of the mesh nearest a point (for a place picked on the body: the one it is on). */
export function triangleAt(mesh: MeshLike, p: Vec3, among?: Iterable<number>): number {
  const P = mesh.positions;
  const I = mesh.indices;
  let best = -1;
  let bd = Infinity;
  const each = among ?? Array.from({ length: Math.floor(I.length / 3) }, (_, i) => i);
  for (const t of each) {
    const A: Vec3 = [P[I[t * 3] * 3], P[I[t * 3] * 3 + 1], P[I[t * 3] * 3 + 2]];
    const B: Vec3 = [P[I[t * 3 + 1] * 3], P[I[t * 3 + 1] * 3 + 1], P[I[t * 3 + 1] * 3 + 2]];
    const C: Vec3 = [P[I[t * 3 + 2] * 3], P[I[t * 3 + 2] * 3 + 1], P[I[t * 3 + 2] * 3 + 2]];
    const [u, v, x] = bary(p, A, B, C);
    const cu = Math.max(0, u);
    const cv = Math.max(0, v);
    const cx = Math.max(0, x);
    const s = cu + cv + cx || 1;
    const q: Vec3 = [(A[0] * cu + B[0] * cv + C[0] * cx) / s, (A[1] * cu + B[1] * cv + C[1] * cx) / s, (A[2] * cu + B[2] * cv + C[2] * cx) / s];
    const d = dist3(p, q);
    if (d < bd) (bd = d), (best = t);
  }
  return best;
}
