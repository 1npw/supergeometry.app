// Symmetry with more than one mirror (Edit Freeform): every move a point makes is made by each of its mirror images
// too - across each plane, and across their combinations (two square planes: four copies of every point, as a
// quarter of a shape shaped once).
import type { Vec3 } from "../doc/types";

/** A mirror plane: through `origin`, square to `normal` (of length 1). */
export interface Mirror {
  origin: Vec3;
  normal: Vec3;
}

/** A rigid move as a 3 x 3 matrix (row by row) and a shift: p -> m p + t. */
export interface Affine {
  m: number[];
  t: Vec3;
}

const ID: Affine = { m: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };

export function applyAffine(g: Affine, p: Vec3): Vec3 {
  const m = g.m;
  return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + g.t[0], m[3] * p[0] + m[4] * p[1] + m[5] * p[2] + g.t[1], m[6] * p[0] + m[7] * p[1] + m[8] * p[2] + g.t[2]];
}

/** The mirror image across a plane: p - 2 n (n . (p - o)). */
export function reflection(pl: Mirror): Affine {
  const [a, b, c] = pl.normal;
  const k = 2 * (a * pl.origin[0] + b * pl.origin[1] + c * pl.origin[2]);
  return { m: [1 - 2 * a * a, -2 * a * b, -2 * a * c, -2 * b * a, 1 - 2 * b * b, -2 * b * c, -2 * c * a, -2 * c * b, 1 - 2 * c * c], t: [k * a, k * b, k * c] };
}

/** a after b. */
function compose(a: Affine, b: Affine): Affine {
  const m: number[] = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m.push(a.m[r * 3] * b.m[c] + a.m[r * 3 + 1] * b.m[3 + c] + a.m[r * 3 + 2] * b.m[6 + c]);
  return { m, t: applyAffine(a, b.t) };
}

function same(a: Affine, b: Affine, size: number): boolean {
  return a.m.every((v, i) => Math.abs(v - b.m[i]) < 1e-6) && a.t.every((v, i) => Math.abs(v - b.t[i]) < Math.max(1e-6, size * 1e-6));
}

/** The most moves the mirrors together may make: more, and they don't close up (planes at an odd angle). */
export const MAX_GROUP = 24;

/**
 * Every move the mirrors make, alone and one after another - the identity first. Two square planes: 4 (each, and the
 * half turn about their line). Planes at an angle that never brings a point back where it was: null.
 */
export function mirrorGroup(planes: Mirror[], size: number): Affine[] | null {
  const gens = planes.map(reflection);
  const out: Affine[] = [ID];
  for (let k = 0; k < out.length; k++)
    for (const g of gens) {
      const h = compose(g, out[k]);
      if (out.some((x) => same(x, h, size))) continue;
      out.push(h);
      if (out.length > MAX_GROUP) return null;
    }
  return out;
}

/** For each move: which point lands on which (from where they are). A point whose image is no point: not in it. */
export function mirrorPerms(group: Affine[], verts: Vec3[], tol: number): Map<number, number>[] {
  return group.map((g) => {
    const m = new Map<number, number>();
    verts.forEach((v, i) => {
      const w = applyAffine(g, v);
      let best = -1;
      let bd = tol;
      verts.forEach((u, j) => {
        const d = Math.hypot(u[0] - w[0], u[1] - w[1], u[2] - w[2]);
        if (d <= bd) ((bd = d), (best = j));
      });
      if (best >= 0) m.set(i, best);
    });
    return m;
  });
}

/**
 * After points moved (`verts` as they are now, `perms` from before): each moved point's images moved to match. A point
 * that a mirror leaves where it is (on its plane) is kept on it - on two planes, on their line. Two moved points
 * that are images of each other: the first one picked (the lower number) leads.
 */
export function mirrorMove(group: Affine[], perms: Map<number, number>[], verts: Vec3[], ids: number[]): void {
  const done = new Set<number>();
  for (const i of [...ids].sort((a, b) => a - b)) {
    if (done.has(i)) continue;
    // Kept where the mirrors that leave it in place need it: the middle of its images under them.
    const own = group.filter((_, k) => perms[k].get(i) === i);
    let p = verts[i];
    if (own.length > 1) {
      const s = own.map((g) => applyAffine(g, p)).reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]] as Vec3, [0, 0, 0] as Vec3);
      p = [s[0] / own.length, s[1] / own.length, s[2] / own.length];
    }
    group.forEach((g, k) => {
      const j = perms[k].get(i);
      if (j === undefined || done.has(j)) return;
      verts[j] = applyAffine(g, p);
      done.add(j);
    });
  }
}

/** How many points have a mirror image across this one plane (other than themselves), and how many have none. */
export function twinsAcross(pl: Mirror, verts: Vec3[], tol: number): { twins: number; alone: number } {
  const [perm] = mirrorPerms([reflection(pl)], verts, tol);
  return { twins: [...perm].filter(([i, j]) => i !== j).length, alone: verts.length - perm.size };
}
