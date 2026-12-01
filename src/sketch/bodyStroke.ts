// Body draw: a line drawn on a body's faces (hundreds of points where the finger went, and the ways over the
// surface between where it was lifted and put down again) made into a few splines through space - the sketch's own
// kind of curve with points off its plane (see SketchEntity "spline", z).
//
// Cut at its sharp corners - and where it goes over a sharp edge of the body, which is a corner in space - and each
// run between them the fewest fit points that keep the curve, as the sketch draws it, within `tol` of the line.

import type { PlaneDef, Vec2, Vec3 } from "../doc/types";
import { dot, sub, toPlane, toWorld } from "../geom";
import { splinePoints } from "./curves";

export interface DrawnPiece {
  points: Vec2[];
  /** Each point's height off the plane. */
  z: number[];
  closed: boolean;
}

const d3 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function segDist3(p: Vec3, a: Vec3, b: Vec3): number {
  const ab: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / L2)) : 0;
  return Math.hypot(p[0] - a[0] - ab[0] * t, p[1] - a[1] - ab[1] * t, p[2] - a[2] - ab[2] * t);
}

function resample(pts: Vec3[], step: number): Vec3[] {
  const out: Vec3[] = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = d3(a, b);
    if (d < 1e-12) continue;
    let t = step - carry;
    while (t <= d) {
      out.push([a[0] + ((b[0] - a[0]) * t) / d, a[1] + ((b[1] - a[1]) * t) / d, a[2] + ((b[2] - a[2]) * t) / d]);
      t += step;
    }
    carry = d - (t - step);
  }
  const last = pts[pts.length - 1];
  if (d3(out[out.length - 1], last) > step * 0.3) out.push(last);
  else out[out.length - 1] = last;
  return out;
}

/** Light smoothing (hand jitter), the ends kept unless it is a loop. */
function smoothed(p: Vec3[], loop: boolean, passes: number): Vec3[] {
  const n = p.length;
  for (let k = 0; k < passes; k++) {
    p = p.map((q, i) => {
      if (!loop && (i === 0 || i === n - 1)) return q;
      const a = p[(i - 1 + n) % n];
      const b = p[(i + 1) % n];
      return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4, (a[2] + 2 * q[2] + b[2]) / 4] as Vec3;
    });
  }
  return p;
}

/** The sharp corners of an evenly spaced line: where it turns more than minTurn over k steps either side. */
function corners(p: Vec3[], loop: boolean, k: number, minTurn: number): number[] {
  const n = p.length;
  const turn = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    if (!loop && (i < k || i > n - 1 - k)) continue;
    const a = p[(i - k + n) % n];
    const b = p[(i + k) % n];
    const q = p[i];
    const u: Vec3 = [q[0] - a[0], q[1] - a[1], q[2] - a[2]];
    const v: Vec3 = [b[0] - q[0], b[1] - q[1], b[2] - q[2]];
    const lu = Math.hypot(...u);
    const lv = Math.hypot(...v);
    if (!(lu > 0 && lv > 0)) continue;
    turn[i] = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv))));
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    if (turn[i] < minTurn) continue;
    let best = true;
    for (let j = -k; j <= k && best; j++) {
      if (!j) continue;
      const m = loop ? (i + j + n) % n : i + j;
      if (m < 0 || m >= n) continue;
      if (turn[m] > turn[i] || (turn[m] === turn[i] && j < 0)) best = false;
    }
    if (best) out.push(i);
  }
  return out;
}

/** Where the sketch puts a spline through these points (their places on the plane and heights), densely. */
function curveOf(uv: Vec2[], z: number[], loop: boolean, plane: PlaneDef, per: number): Vec3[] {
  const flat = splinePoints(uv, loop, "fit", per);
  const high = splinePoints(z.map((v): Vec2 => [v, 0]), loop, "fit", per).map((q) => q[0]);
  const n = plane.normal;
  return flat.map((q, i) => {
    const at = toWorld(plane, q);
    const h = high[Math.min(i, high.length - 1)] ?? 0;
    return [at[0] + n[0] * h, at[1] + n[1] * h, at[2] + n[2] * h] as Vec3;
  });
}

/** The fewest of the run's points that, as the fit points of the sketch's spline, keep it within tol of the run. */
function fitRun(run: Vec3[], loop: boolean, plane: PlaneDef, tol: number): DrawnPiece {
  const n = run.length;
  const uvAll = run.map((p) => toPlane(plane, p));
  const zAll = run.map((p) => dot(sub(p, plane.origin), plane.normal));
  const piece = (ix: number[]): DrawnPiece => ({ points: ix.map((i) => uvAll[i]), z: ix.map((i) => zAll[i]), closed: loop });
  if (n <= (loop ? 4 : 3)) return piece(run.map((_, i) => i));
  const PER = 12;
  const idx: number[] = loop ? [0, 1, 2, 3].map((i) => Math.floor((i * n) / 4)) : [0, Math.floor(n / 2), n - 1];
  // The point of the run furthest from the curve (measured against the spans round its own), or -1 within tol.
  const worst = (ix: number[]): number => {
    let curve = curveOf(ix.map((i) => uvAll[i]), ix.map((i) => zAll[i]), loop, plane, PER);
    if (curve.length === 2) curve = Array.from({ length: PER + 1 }, (_, k) => [0, 1, 2].map((c) => curve[0][c] + ((curve[1][c] - curve[0][c]) * k) / PER) as Vec3);
    const spans = loop ? ix.length : ix.length - 1;
    let w = -1;
    let wd = tol;
    let s = 0;
    for (let i = 0; i < n; i++) {
      while (s < ix.length - 1 && i >= ix[s + 1]) s++;
      if (i === ix[s]) continue;
      let d = Infinity;
      for (let t = s - 1; t <= s + 1; t++) {
        const sp = loop ? (t + spans) % spans : t;
        if (sp < 0 || sp >= spans) continue;
        for (let k = sp * PER + 1; k <= (sp + 1) * PER && k < curve.length; k++) d = Math.min(d, segDist3(run[i], curve[k - 1], curve[k]));
      }
      if (d > wd) (wd = d), (w = i);
    }
    if (w >= 0) return w;
    // And the curve within tol of the line all along: between two of its points it can stray where the line's
    // shadow on the plane turns back on itself (a loop drawn round a cylinder's side, seen from its end), however
    // near every point of the line is to some part of it. The run's middle point there is added.
    for (let sp = 0; sp < spans; sp++) {
      const i0 = ix[sp];
      const i1 = sp + 1 < ix.length ? ix[sp + 1] : n;
      if (i1 - i0 < 2) continue;
      for (let k = sp * PER + 1; k < (sp + 1) * PER && k < curve.length; k++) {
        let d = Infinity;
        for (let i = i0; i < i1; i++) d = Math.min(d, segDist3(curve[k], run[i], run[(i + 1) % n]));
        if (d > tol) return Math.floor((i0 + i1) / 2) % n;
      }
    }
    return -1;
  };
  for (let guard = 0; guard < n; guard++) {
    const w = worst(idx);
    if (w < 0) break;
    idx.push(w);
    idx.sort((x, y) => x - y);
  }
  const keep = loop ? 3 : 2;
  for (let j = loop ? 0 : 1; j < idx.length - (loop ? 0 : 1) && idx.length > keep; ) {
    const without = idx.filter((_, m) => m !== j);
    if (worst(without) < 0) idx.splice(j, 1);
    else j++;
  }
  return piece(idx);
}

/**
 * A line drawn on a body as the sketch's splines through space. `closed`: it came back round to its start (its last
 * point joins its first). Pieces meet end to end (exactly), a loop's last back at its first. `smooth`: a hand's
 * stroke is smoothed a little first; the shortest ways between points tapped are not (they are exact, and their
 * corners - at the points, over the body's edges - stay where they are).
 */
export function fitBodyLine(raw: Vec3[], closed: boolean, plane: PlaneDef, tol: number, smooth = true): DrawnPiece[] {
  const pts: Vec3[] = [];
  for (const p of raw) if (!pts.length || d3(p, pts[pts.length - 1]) > tol * 0.25) pts.push(p);
  if (closed && pts.length > 2 && d3(pts[0], pts[pts.length - 1]) <= tol * 0.25) pts.pop();
  if (pts.length < 2) return [];
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += d3(pts[i - 1], pts[i]);
  if (closed) L += d3(pts[pts.length - 1], pts[0]);
  if (L < tol * 4) return [];
  const step = Math.max(tol, L / 1500);
  let p = closed ? resample([...pts, pts[0]], step) : resample(pts, step);
  if (closed) {
    p.pop();
    if (p.length < 6) closed = false;
  }
  p = smoothed(p, closed, smooth ? 2 : 0);
  const k = Math.max(2, Math.round((tol * 5) / step));
  const cut = corners(p, closed, k, (50 * Math.PI) / 180);
  if (closed && !cut.length) return [fitRun(p, true, plane, tol)];
  const runs: Vec3[][] = [];
  if (closed) {
    const n = p.length;
    for (let j = 0; j < cut.length; j++) {
      const s = cut[j];
      const e = cut[(j + 1) % cut.length];
      const run: Vec3[] = [];
      for (let i = s; ; i = (i + 1) % n) {
        run.push(p[i]);
        if (i === e && run.length > 1) break;
      }
      runs.push(run);
    }
  } else {
    const at = [0, ...cut, p.length - 1];
    for (let j = 1; j < at.length; j++) runs.push(p.slice(at[j - 1], at[j] + 1));
  }
  const pieces = runs.filter((r) => r.length >= 2).map((r) => fitRun(r, false, plane, tol));
  // Each piece starts exactly where the one before ends (and round a loop).
  const join = (a: DrawnPiece, b: DrawnPiece) => {
    b.points[0] = a.points[a.points.length - 1];
    b.z[0] = a.z[a.z.length - 1];
  };
  for (let i = 1; i < pieces.length; i++) join(pieces[i - 1], pieces[i]);
  if (closed && pieces.length > 1) join(pieces[pieces.length - 1], pieces[0]);
  return pieces;
}
