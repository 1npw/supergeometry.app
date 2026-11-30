// Run: npx tsx tests/freeformmirror.test.ts - Edit Freeform's symmetry with more than one mirror: the moves the
// planes make together, which cage point lands on which, and a move made by every image of a point - kept on a
// plane it is on, and on two planes' line.
import { check, done } from "./kit";
import { boxCage } from "../src/freeform/cage";
import { mirrorGroup, mirrorMove, mirrorPerms, twinsAcross, type Mirror } from "../src/freeform/mirror";
import type { Vec3 } from "../src/doc/types";

const S = 40;
const box = boxCage([S, S, S], 2, [0, 0, S / 2]);
const V = () => box.verts.map((v) => [...v] as Vec3);
const X: Mirror = { origin: [0, 0, 20], normal: [1, 0, 0] };
const Y: Mirror = { origin: [0, 0, 20], normal: [0, 1, 0] };
const near = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6;
const tol = 1e-3;

check("one plane: two moves (itself and the mirror)", mirrorGroup([X], S)?.length === 2);
const g2 = mirrorGroup([X, Y], S)!;
check("two square planes: four moves (each mirror, and the half turn about their line)", g2.length === 4, g2.length);
check("the same plane twice: still two", mirrorGroup([X, X], S)?.length === 2);
const d45: Mirror = { origin: [0, 0, 0], normal: [Math.SQRT1_2, Math.SQRT1_2, 0] };
check("two planes at 45 degrees: eight", mirrorGroup([X, d45], S)?.length === 8, mirrorGroup([X, d45], S)?.length);
const odd: Mirror = { origin: [0, 0, 0], normal: [Math.cos(1), Math.sin(1), 0] };
check("two planes at an angle that never closes up: refused (null)", mirrorGroup([X, odd], S) === null);

const verts = V();
const perms = mirrorPerms(g2, verts, tol);
check("every cage point has its image under each of the four", perms.every((m) => m.size === verts.length), perms.map((m) => m.size));
check("each plane alone: every point has a twin or is on it", twinsAcross(X, verts, tol).alone === 0 && twinsAcross(Y, verts, tol).alone === 0);

// A top corner moved: its three images move to match.
const c = verts.findIndex((v) => v[0] > 19 && v[1] > 19 && v[2] > 39);
verts[c] = [verts[c][0] + 3, verts[c][1] + 2, verts[c][2] + 5];
mirrorMove(g2, perms, verts, [c]);
const at = (x: number, y: number) => verts.findIndex((_, i) => {
  const b = box.verts[i];
  return Math.sign(b[0]) === x && Math.sign(b[1]) === y && b[2] > 39;
});
const zTop = Math.max(...box.verts.map((v) => v[2])) + 5;
check("corner moved: the one across X", near(verts[at(-1, 1)], [-23, 22, zTop]), verts[at(-1, 1)]);
check("corner moved: the one across Y", near(verts[at(1, -1)], [23, -22, zTop]), verts[at(1, -1)]);
check("corner moved: the one across both", near(verts[at(-1, -1)], [-23, -22, zTop]), verts[at(-1, -1)]);
check("corner moved: itself as moved", near(verts[c], [23, 22, zTop]), verts[c]);

// A point on the X plane (middle of the front top edge) pulled sideways: kept on the plane, its Y image follows.
const v2 = V();
const p2 = mirrorPerms(g2, v2, tol);
const m = v2.findIndex((v) => Math.abs(v[0]) < 1e-9 && v[1] > 19 && v[2] > 39);
v2[m] = [4, 23, 43];
mirrorMove(g2, p2, v2, [m]);
const m2 = v2.findIndex((_, i) => Math.abs(box.verts[i][0]) < 1e-9 && box.verts[i][1] < -19 && box.verts[i][2] > 39);
check("on one plane: kept on it (x back to 0), out and up as moved", near(v2[m], [0, 23, 43]), v2[m]);
check("its image across Y follows", near(v2[m2], [0, -23, 43]), v2[m2]);

// The middle of the top, on both planes: kept on their line (only up and down).
const v3 = V();
const p3 = mirrorPerms(g2, v3, tol);
const top = v3.findIndex((v) => Math.abs(v[0]) < 1e-9 && Math.abs(v[1]) < 1e-9 && v[2] > 39);
v3[top] = [3, -2, 46];
mirrorMove(g2, p3, v3, [top]);
check("on both planes: kept on their line", near(v3[top], [0, 0, 46]), v3[top]);

// Two moved points that are images of each other: the lower number leads.
const v4 = V();
const p4 = mirrorPerms(g2, v4, tol);
const a = at(1, 1), b = at(-1, 1);
const [lo, hi] = a < b ? [a, b] : [b, a];
v4[lo] = [v4[lo][0], v4[lo][1], 50];
v4[hi] = [v4[hi][0], v4[hi][1], 60];
mirrorMove(g2, p4, v4, [a, b]);
check("two images moved at once: the first one leads", Math.abs(v4[hi][2] - 50) < 1e-9 && Math.abs(v4[lo][2] - 50) < 1e-9, [v4[lo][2], v4[hi][2]]);
done();
