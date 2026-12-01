// Run: npx tsx tests/surfacepath.test.ts - Body draw's shortest way over a body's surface, on the body's display
// mesh as the view has it: on one face a straight line; over an edge, the straight line on the two faces laid out
// flat; from the top round to the bottom, down the nearest side; round a cylinder, the line on it unrolled. Each
// point of the way is on the surface.
import { check, done, near } from "./kit";
import { makeBaseBox, makeCylinder, type Shape3D } from "replicad";
import { surfacePath, triangleAt, type MeshLike } from "../src/sketch/surfacePath";
import type { Vec3 } from "../src/doc/types";

const meshOf = (s: Shape3D): MeshLike => {
  const m = s.mesh({ tolerance: 0.01, angularTolerance: 0.1 });
  return { positions: Float32Array.from(m.vertices), indices: Uint32Array.from(m.triangles) };
};
const length = (pts: Vec3[]) => pts.reduce((L, p, i) => (i ? L + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1], p[2] - pts[i - 1][2]) : 0), 0);
const way = (m: MeshLike, a: Vec3, b: Vec3) => surfacePath(m, { p: a, tri: triangleAt(m, a) }, { p: b, tri: triangleAt(m, b) });

const box = makeBaseBox(40, 30, 20).translate([20, 15, 0]) as Shape3D; // 0..40, 0..30, 0..20
const bm = meshOf(box);
const onBox = (p: Vec3) => Math.min(Math.abs(p[0]), Math.abs(p[0] - 40), Math.abs(p[1]), Math.abs(p[1] - 30), Math.abs(p[2]), Math.abs(p[2] - 20)) < 1e-4;
{
  const p = way(bm, [5, 5, 20], [35, 25, 20]);
  check("on one face: the straight line", !!p && near(length(p), Math.hypot(30, 20), 1e-4) && p.every(onBox), p && [length(p), p.length]);
}
{
  // Top to front: the front laid out beyond the edge, (30, 0, 10) is at (30, -10) - 32.016 from (10, 15).
  const p = way(bm, [10, 15, 20], [30, 0, 10]);
  check("over an edge: straight on the two faces laid out flat", !!p && near(length(p), Math.hypot(20, 25), 1e-4) && p.every(onBox), p && [length(p), p]);
}
{
  // Top middle to bottom middle: down the nearer sides (15 + 20 + 15), not the far ones (20 + 20 + 20).
  const p = way(bm, [20, 15, 20], [20, 15, 0]);
  check("top to bottom: over the nearest side, 50", !!p && near(length(p), 50, 1e-4) && p.every(onBox), p && [length(p), p]);
}
{
  // Round a corner, top to the side x = 40 to the front: three faces.
  const p = way(bm, [36, 4, 20], [40, 2, 2]);
  const L = p ? length(p) : NaN;
  // Unfolded either way round the corner; the shortest of the two ways is at most the straight line through the corner's edges.
  check("round a corner: on the surface, no longer than over either edge", !!p && p.every(onBox) && L <= Math.hypot(36 - 40, 4 - 2) + 18 + 1e-6, p && [L, p.length]);
}
{
  const cyl = makeCylinder(10, 20) as Shape3D;
  const cm = meshOf(cyl);
  const a: Vec3 = [10, 0, 10];
  const b: Vec3 = [10 * Math.cos(1), 10 * Math.sin(1), 15];
  const p = way(cm, a, b);
  const L = p ? length(p) : NaN;
  const r = (q: Vec3) => Math.hypot(q[0], q[1]);
  check("round a cylinder: the line on it unrolled (10 round, 5 up)", !!p && Math.abs(L - Math.hypot(10, 5)) < 0.02 && p.every((q) => r(q) <= 10 + 1e-4 && r(q) > 9.9), p && [L, Math.hypot(10, 5), p.length]);
}
{
  // Many at once (the finger lifted and put down again and again): quick.
  const t0 = performance.now();
  for (let i = 0; i < 50; i++) way(bm, [1 + i * 0.7, 3, 20], [39, 29 - i * 0.5, 20 - i * 0.3]);
  const ms = performance.now() - t0;
  check("fifty ways on a block: quick", ms < 1000, `${ms.toFixed(0)} ms`);
}
done();
