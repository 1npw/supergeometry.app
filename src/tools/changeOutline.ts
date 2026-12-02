// What a step being made adds or takes away, outlined: the lines of the body that are new with the step, and the
// lines that were there before it and are gone - found from the two bodies as they are drawn (the one before the
// tool was opened, the one its preview shows), with nothing asked of the kernel. Green where the body gained
// material, red where it lost some.
//
// A straight edge that only grew or shrank (a block's upright corners, with its top pulled up) is told apart along
// its line: only the stretch that is new, or gone, is drawn - not the whole corner.

import type { BodyMesh } from "../kernel/protocol";

export const ADDED = 0x4ade80;
export const REMOVED = 0xff5a5a;

/** The body's volume, from its triangles (0 for one that is not closed). */
export function meshVolume(m: BodyMesh): number {
  if (m.openEdges?.length) return 0;
  const p = m.positions;
  const ix = m.indices;
  let v = 0;
  for (let k = 0; k + 2 < ix.length; k += 3) {
    const [a, b, c] = [3 * ix[k], 3 * ix[k + 1], 3 * ix[k + 2]];
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return Math.abs(v) / 6;
}

const Q = (v: number) => Math.round(v * 1000);

/** A straight edge's line, as a key (the same for every edge along it), and where along it the edge runs. */
function lineOf(a: ArrayLike<number>, b: ArrayLike<number>): { key: string; t0: number; t1: number; d: number[]; o: number[] } | null {
  let d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const L = Math.hypot(d[0], d[1], d[2]);
  if (!(L > 1e-9)) return null;
  d = d.map((x) => x / L);
  // (One way along it, whichever way the edge runs.)
  const lead = Math.abs(d[0]) > 1e-6 ? d[0] : Math.abs(d[1]) > 1e-6 ? d[1] : d[2];
  if (lead < 0) d = d.map((x) => -x);
  const ta = a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
  const tb = b[0] * d[0] + b[1] * d[1] + b[2] * d[2];
  // The point of the line nearest the origin: the same for every edge on it.
  const o = [a[0] - d[0] * ta, a[1] - d[1] * ta, a[2] - d[2] * ta];
  return { key: `${d.map((x) => Math.round(x * 1e4)).join()}|${o.map(Q).join()}`, t0: Math.min(ta, tb), t1: Math.max(ta, tb), d, o };
}

/** The lines of `now` that `was` does not have, as pairs of points. */
function newLines(now: BodyMesh, was: BodyMesh | undefined): number[] {
  const out: number[] = [];
  const pieces = new Set<string>();
  const lines = new Map<string, [number, number][]>();
  // The round edges the body had: one of them that is there still - the same kind, ends, middle and length - is not
  // new, though it is drawn in other pieces (how finely a round edge is drawn goes by the body's size: a block
  // made longer had its far end's arcs, untouched, shown as new).
  const curved: BodyMesh["edges"] = [];
  const near = (a: ArrayLike<number>, b: ArrayLike<number>, tol: number) => Math.abs(a[0] - b[0]) <= tol && Math.abs(a[1] - b[1]) <= tol && Math.abs(a[2] - b[2]) <= tol;
  const hadCurve = (e: BodyMesh["edges"][number]): boolean => {
    const tol = 1e-4 * (1 + e.length);
    return curved.some((w) => w.type === e.type && Math.abs(w.length - e.length) <= tol && near(w.mid, e.mid, tol) && ((near(w.start, e.start, tol) && near(w.end, e.end, tol)) || (near(w.start, e.end, tol) && near(w.end, e.start, tol))));
  };
  if (was) {
    const e = was.edgePositions;
    for (let k = 0; k + 5 < e.length; k += 6) {
      const [a, b] = [`${Q(e[k])},${Q(e[k + 1])},${Q(e[k + 2])}`, `${Q(e[k + 3])},${Q(e[k + 4])},${Q(e[k + 5])}`];
      pieces.add(a < b ? `${a}|${b}` : `${b}|${a}`);
    }
    for (const edge of was.edges) {
      if (edge.type !== "LINE") {
        curved.push(edge);
        continue;
      }
      const l = lineOf(edge.start, edge.end);
      if (l) lines.set(l.key, [...(lines.get(l.key) ?? []), [l.t0, l.t1]]);
    }
  }
  const e = now.edgePositions;
  for (const g of now.edgeGroups) {
    const edge = now.edges[g.edge];
    const l = edge?.type === "LINE" ? lineOf(edge.start, edge.end) : null;
    if (l) {
      // What is left of it once every stretch the body had before is taken out.
      let left: [number, number][] = [[l.t0, l.t1]];
      for (const [a, b] of lines.get(l.key) ?? []) left = left.flatMap(([x, y]) => (b <= x + 1e-6 || a >= y - 1e-6 ? [[x, y]] : [...(a > x + 1e-6 ? [[x, a]] : []), ...(b < y - 1e-6 ? [[b, y]] : [])]) as [number, number][]);
      for (const [x, y] of left) if (y - x > 1e-4) out.push(l.o[0] + l.d[0] * x, l.o[1] + l.d[1] * x, l.o[2] + l.d[2] * x, l.o[0] + l.d[0] * y, l.o[1] + l.d[1] * y, l.o[2] + l.d[2] * y);
      continue;
    }
    if (edge && curved.length && hadCurve(edge)) continue;
    for (let j = g.start; j + 1 < g.start + g.count; j += 2) {
      const k = j * 3;
      const [a, b] = [`${Q(e[k])},${Q(e[k + 1])},${Q(e[k + 2])}`, `${Q(e[k + 3])},${Q(e[k + 4])},${Q(e[k + 5])}`];
      if (!pieces.has(a < b ? `${a}|${b}` : `${b}|${a}`)) out.push(e[k], e[k + 1], e[k + 2], e[k + 3], e[k + 4], e[k + 5]);
    }
  }
  return out;
}

/** Where a point is to a body, from its triangles: inside it, outside it, or on its skin (to `tol`). */
function sideOf(tris: Float64Array, p: number[], tol: number): "in" | "out" | "on" {
  // A ray from the point, a way no face of a drawn part is likely to run along: in, where it leaves the body an odd
  // number of times.
  const d = [0.5377, 0.3141, 0.7823];
  let hits = 0;
  for (let k = 0; k < tris.length; k += 9) {
    const [ax, ay, az] = [tris[k], tris[k + 1], tris[k + 2]];
    const [e1x, e1y, e1z] = [tris[k + 3] - ax, tris[k + 4] - ay, tris[k + 5] - az];
    const [e2x, e2y, e2z] = [tris[k + 6] - ax, tris[k + 7] - ay, tris[k + 8] - az];
    const [px, py, pz] = [d[1] * e2z - d[2] * e2y, d[2] * e2x - d[0] * e2z, d[0] * e2y - d[1] * e2x];
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-14) continue;
    const [tx, ty, tz] = [p[0] - ax, p[1] - ay, p[2] - az];
    const u = (tx * px + ty * py + tz * pz) / det;
    if (u < -1e-9 || u > 1 + 1e-9) continue;
    const [qx, qy, qz] = [ty * e1z - tz * e1y, tz * e1x - tx * e1z, tx * e1y - ty * e1x];
    const v = (d[0] * qx + d[1] * qy + d[2] * qz) / det;
    if (v < -1e-9 || u + v > 1 + 1e-9) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (Math.abs(t) <= tol) return "on";
    if (t > 0) hits++;
  }
  return hits % 2 ? "in" : "out";
}

function trianglesOf(m: BodyMesh): Float64Array {
  const out = new Float64Array(m.indices.length * 3);
  for (let k = 0; k < m.indices.length; k++) {
    const v = 3 * m.indices[k];
    out[3 * k] = m.positions[v];
    out[3 * k + 1] = m.positions[v + 1];
    out[3 * k + 2] = m.positions[v + 2];
  }
  return out;
}

/**
 * A point on a body's skin, stepped a little way into each of the body's own triangles it lies on: where those
 * steps come to, to another body. (A line that lies on the other body's skin is neither in it nor out of it - the
 * faces beside the line say which: a boss's foot on a plate's top has the boss's wall beside it, outside the
 * plate; a pocket's rim has the pocket's wall, inside it.)
 */
function besideOf(own: Float64Array, other: Float64Array, p: number[], tol: number): "in" | "out" | "on" {
  let found: "in" | "out" | "on" = "on";
  for (let k = 0; k < own.length; k += 9) {
    const a = [own[k], own[k + 1], own[k + 2]];
    const e1 = [own[k + 3] - a[0], own[k + 4] - a[1], own[k + 5] - a[2]];
    const e2 = [own[k + 6] - a[0], own[k + 7] - a[1], own[k + 8] - a[2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const nn = Math.hypot(n[0], n[1], n[2]);
    if (nn < 1e-14) continue;
    const w = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
    if (Math.abs(w[0] * n[0] + w[1] * n[1] + w[2] * n[2]) / nn > tol) continue;
    // (Where in the triangle: its two sides' shares.)
    const [d11, d12, d22] = [e1[0] * e1[0] + e1[1] * e1[1] + e1[2] * e1[2], e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2], e2[0] * e2[0] + e2[1] * e2[1] + e2[2] * e2[2]];
    const [w1, w2] = [w[0] * e1[0] + w[1] * e1[1] + w[2] * e1[2], w[0] * e2[0] + w[1] * e2[1] + w[2] * e2[2]];
    const det = d11 * d22 - d12 * d12;
    const [u, v] = [(d22 * w1 - d12 * w2) / det, (d11 * w2 - d12 * w1) / det];
    if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
    // A step from the point towards the triangle's middle: far enough to be off the line, near enough to be beside it.
    const c = [a[0] + (e1[0] + e2[0]) / 3, a[1] + (e1[1] + e2[1]) / 3, a[2] + (e1[2] + e2[2]) / 3];
    const to = [c[0] - p[0], c[1] - p[1], c[2] - p[2]];
    const L = Math.hypot(to[0], to[1], to[2]);
    if (L < tol * 4) continue;
    const step = Math.min(L * 0.5, tol * 200);
    const side = sideOf(other, [p[0] + (to[0] / L) * step, p[1] + (to[1] / L) * step, p[2] + (to[2] / L) * step], tol);
    if (side !== "on") {
      // (Both sides found, one each way: a line where the two skins cross - by the first.)
      if (found === "on") found = side;
    }
  }
  return found;
}

/**
 * The change from `was` (the body before the step; none: the step made the body) to `now`: the lines to draw where
 * material was added, and those where it was taken away - or null where nothing of the kind changed. `old`: those
 * of them that are the body's lines as it was (gone with the step), for a tool that draws the shape before it in a
 * colour of its own.
 *
 * Each line is told by where it lies: one the body has now, outside the body as it was, is at material added -
 * inside it, at material taken away; one the body had and has no more, inside the body as it is now, was covered
 * by material added - outside it, was taken away. So a step that does both at once (a face tilted about its
 * middle: one half out of the body, the other into it) is drawn in both colours, parted where the face turns. A
 * straight line that crosses from the one into the other is cut there. A line on the other body's skin goes by the
 * faces beside it (see besideOf).
 */
export function bodyChange(was: BodyMesh | undefined, now: BodyMesh): { added: number[]; removed: number[]; old: { added: number[]; removed: number[] } } | null {
  if (now.edgePositions.length / 6 > 120_000 || (was && was.edgePositions.length / 6 > 120_000)) return null;
  const [v0, v1] = [was ? meshVolume(was) : 0, meshVolume(now)];
  const fresh = newLines(now, was);
  const gone = was ? newLines(was, now) : [];
  if (!fresh.length && !gone.length) return null;
  const same = Math.abs(v1 - v0) <= 1e-6 * Math.max(v0, v1, 1e-9);
  // (The same volume, and not a line of it where it was: a body moved - nothing added, nothing taken away.)
  if (same && was && gone.length >= was.edgePositions.length) return null;
  const [added, removed, oldAdded, oldRemoved]: number[][] = [[], [], [], []];
  if (!was) return { added: fresh, removed, old: { added: oldAdded, removed: oldRemoved } };
  const grew = v1 >= v0;
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const m of [was, now]) for (let k = 0; k < m.positions.length; k++) [lo[k % 3], hi[k % 3]] = [Math.min(lo[k % 3], m.positions[k]), Math.max(hi[k % 3], m.positions[k])];
  const tol = 1e-5 * (Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1);
  // (Too much to tell line by line - a body of very many triangles: by the whole, as one colour.)
  const work = (fresh.length + gone.length) / 6;
  const cheap = work * (was.indices.length + now.indices.length) > 6e7;
  const [trisWas, trisNow] = cheap ? [new Float64Array(0), new Float64Array(0)] : [trianglesOf(was), trianglesOf(now)];
  const sort = (segs: number[], own: Float64Array, other: Float64Array, inIs: number[], outIs: number[], whole: number[]) => {
    if (cheap) return void whole.push(...segs);
    const N = work * other.length > 4e7 ? 1 : 12;
    const at = (k: number, t: number) => [segs[k] + (segs[k + 3] - segs[k]) * t, segs[k + 1] + (segs[k + 4] - segs[k + 1]) * t, segs[k + 2] + (segs[k + 5] - segs[k + 2]) * t];
    const where = (k: number, t: number): "in" | "out" | "on" => {
      const p = at(k, t);
      const side = sideOf(other, p, tol);
      return side === "on" ? besideOf(own, other, p, tol) : side;
    };
    const put = (k: number, a: number, b: number, side: "in" | "out" | "on") => {
      if (b - a < 1e-9) return;
      (side === "in" ? inIs : side === "out" ? outIs : whole).push(...at(k, a), ...at(k, b));
    };
    for (let k = 0; k + 5 < segs.length; k += 6) {
      // The line in pieces, each told at its middle; where two pieces next to each other differ, the place between
      // them where it changes is found (halving) and the line cut there.
      let from = 0;
      let last = where(k, 0.5 / N);
      for (let i = 1; i <= N; i++) {
        const next = i < N ? where(k, (i + 0.5) / N) : null;
        if (next === last) continue;
        let cut = i / N;
        if (next && next !== "on" && last !== "on") {
          let [a, b] = [(i - 0.5) / N, (i + 0.5) / N];
          for (let n = 0; n < 12; n++) {
            const mid = (a + b) / 2;
            if (where(k, mid) === last) a = mid;
            else b = mid;
          }
          cut = (a + b) / 2;
        }
        put(k, from, next ? cut : 1, last);
        from = cut;
        if (next) last = next;
      }
    }
  };
  // What the body has now: outside the old one, added; inside it, taken away.
  sort(fresh, trisNow, trisWas, removed, added, grew ? added : removed);
  // What it had: inside the new one, covered by what was added; outside it, taken away.
  sort(gone, trisWas, trisNow, oldAdded, oldRemoved, grew ? oldAdded : oldRemoved);
  return added.length || removed.length || oldAdded.length || oldRemoved.length ? { added, removed, old: { added: oldAdded, removed: oldRemoved } } : null;
}

/** The colour a tool draws the shape as it was in, where it tells it apart from what is added and taken away. */
export const BEFORE = 0xf2f4f8;
