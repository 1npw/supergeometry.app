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

/**
 * The change from `was` (the body before the step; none: the step made the body) to `now`: the lines to draw, and
 * whether material was added or taken away - or null where nothing of the kind changed (the same volume: a body
 * moved, a face split).
 */
export function bodyChange(was: BodyMesh | undefined, now: BodyMesh): { segs: number[]; added: boolean } | null {
  if (now.edgePositions.length / 6 > 120_000 || (was && was.edgePositions.length / 6 > 120_000)) return null;
  const [v0, v1] = [was ? meshVolume(was) : 0, meshVolume(now)];
  if (Math.abs(v1 - v0) <= 1e-6 * Math.max(v0, v1, 1e-9)) return null;
  const segs = [...newLines(now, was), ...(was ? newLines(was, now) : [])];
  return segs.length ? { segs, added: v1 > v0 } : null;
}
