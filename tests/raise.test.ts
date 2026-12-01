// Run: npx tsx tests/raise.test.ts - Raise / Sink: faces picked on a body moved out from it by a distance, square to
// them everywhere, a freeform skin from the drawn outline to the moved copy (or in: a pocket). A disc Body draw cut on
// a block's top raised and sunk; two half discs over the block's edge raised as one piece, round the edge in a curve,
// and sunk (the copies cut back where they meet under it); a patch on a cylinder's side; a whole face raised (sunk:
// Move Face's work, said); sunk deeper than the block (through it), raised into a wall beside it (joined to the wall), raised into a shelf over it; three squares round an inside corner raised and sunk, both rounded there.
// Then the same through the engine, as steps: Body draw, then Raise.
import { after, block, check, done, health, sketch, XY } from "./kit";
import { getOC, makeBaseBox, makeCylinder, type Face, type Shape3D } from "replicad";
import { drawOnto } from "../src/kernel/wrap";
import { raiseFaces } from "../src/kernel/raise";
import { fitBodyLine } from "../src/sketch/bodyStroke";
import type { FaceRef, Feature, SketchEntity, Vec3 } from "../src/doc/types";

const vol = (s: Shape3D) => health(s).volume;
const ring = (n: number, f: (t: number) => Vec3) => Array.from({ length: n }, (_, i) => f((i / n) * 2 * Math.PI));
const box = () => makeBaseBox(40, 30, 20).translate([20, 15, 0]) as Shape3D;
const small = (s: Shape3D, max: number) => s.faces.filter((f) => areaOf(f) < max);
/** A face's area, closely. */
function areaOf(f: Face): number {
  const oc = getOC() as unknown as { GProp_GProps: new () => { Mass(): number; delete(): void }; BRepGProp: { SurfaceProperties(s: unknown, g: unknown, eps: number, skip: boolean): number } };
  const g = new oc.GProp_GProps();
  oc.BRepGProp.SurfaceProperties(f.wrapped, g, 1e-7, false);
  const m = g.Mass();
  g.delete();
  return m;
}

const run = (name: string, body: Shape3D, faces: Face[], d: number, want: number, tol: number) => {
  const t0 = Date.now();
  try {
    const out = raiseFaces(body, faces, d);
    const h = health(out);
    const dv = h.volume - vol(body);
    check(`${name}: ${d > 0 ? "raised" : "sunk"} ${Math.abs(d)} - the volume ${dv > 0 ? "+" : ""}${want.toFixed(1)}, the body sound`, h.healthy && Math.abs(dv - want) < tol, { dv: +dv.toFixed(2), faces: out.faces.length, ms: Date.now() - t0 });
  } catch (e) {
    check(`${name}: ${String(e)}`, false);
  }
};

{
  const b = drawOnto(box(), [{ pts: ring(120, (t) => [20 + 6 * Math.cos(t), 15 + 6 * Math.sin(t), 20]), closed: true }]);
  const disc = small(b, 200);
  run("a disc on the top", b, disc, 2, Math.PI * 36 * 2, 1);
  run("a disc on the top", b, disc, -1, -Math.PI * 36, 1);
}
{
  const over = ring(160, (t): Vec3 => {
    const x = 20 + 6 * Math.cos(t);
    const s = 6 * Math.sin(t);
    return s >= 0 ? [x, s, 20] : [x, 0, 20 + s];
  });
  const b = drawOnto(box(), [{ pts: over, closed: true }]);
  const halves = small(b, 100);
  // Raised: both halves, and round the edge between them a quarter round of radius 2 along the 12 of edge.
  run("two half discs over an edge, one piece", b, halves, 2, Math.PI * 18 * 2 * 2 + (Math.PI * 4 * 12) / 4, 1.5);
  // Sunk: both halves, less the corner inside the edge they share (1 x 1 along 12).
  // Sunk: both halves, less the corner inside the edge they share (1 x 1 along 12) - and the floor's ridge under the edge
  // rounded, as the raise is over it (radius 1: a little more taken).
  run("two half discs over an edge, one piece", b, halves, -1, -(Math.PI * 18 * 2 - 12) - (1 - Math.PI / 4) * 12, 1);
}
{
  const cyl = makeCylinder(10, 20) as Shape3D;
  const b = drawOnto(cyl, [{ pts: ring(160, (t): Vec3 => { const phi = 0.4 * Math.cos(t); return [10 * Math.cos(phi), 10 * Math.sin(phi), 10 + 4 * Math.sin(t)]; }), closed: true }]);
  const patch = small(b, 100);
  // A patch of 16 pi on a radius 10: raised 1, the area grows with the radius (x 1 + 1/20 on average); sunk, shrinks.
  run("a patch on a cylinder's side", b, patch, 1, Math.PI * 16 * (1 + 1 / 20), 1);
  run("a patch on a cylinder's side", b, patch, -1, -Math.PI * 16 * (1 - 1 / 20), 1);
}
{
  const b = box();
  run("a whole face (the top)", b, b.faces.filter((f) => f.normalAt().z > 0.99), 3, 1200 * 3, 0.5);
  let said = "";
  try {
    raiseFaces(b, b.faces.filter((f) => f.normalAt().z > 0.99), -1);
  } catch (e) {
    said = String(e);
  }
  check("a whole face sunk up to the body's edge: Move Face's work, said (the sides would lose a strip)", /Move Face/.test(said), said);
}
{
  // Sunk 25 into a block 20 high: a hole right through (taken off as a piece - the copy is out below it).
  const b = drawOnto(box(), [{ pts: ring(120, (t) => [20 + 6 * Math.cos(t), 15 + 6 * Math.sin(t), 20]), closed: true }]);
  run("a disc on the top, sunk past the bottom", b, small(b, 200), -25, -Math.PI * 36 * 20, 1);
}
{
  // An L: a disc drawn on the floor 2 from the wall, raised 5 - into the wall beside it, joined to it (put on as a
  // piece: the wall's own faces are in the way of the skin).
  const L = (makeBaseBox(40, 30, 10).translate([20, 15, 0]) as Shape3D).fuse(makeBaseBox(10, 30, 30).translate([35, 15, 0]) as Shape3D) as Shape3D;
  const b = drawOnto(L, [{ pts: ring(120, (t) => [24 + 4 * Math.cos(t), 15 + 4 * Math.sin(t), 10]), closed: true }]);
  // (The disc reaches x 28; the wall starts at 30: the raised disc 5 high clears it - all of it is added.)
  run("a disc on an L's floor, raised beside the wall", b, small(b, 100), 5, Math.PI * 16 * 5, 1);
  const c = drawOnto(L, [{ pts: ring(120, (t) => [26 + 4 * Math.cos(t), 15 + 4 * Math.sin(t), 10]), closed: true }]);
  // Moved closer: the disc's outline is 0 from the wall at x 30 - touching it; raised, it is joined to the wall.
  run("a disc on an L's floor touching the wall, raised into it", c, small(c, 100), 5, Math.PI * 16 * 5, 1);
}
{
  // Under an overhang: a floor 10 high, a post at one end up to 20, and from it a shelf 14 to 20 over the floor. A
  // disc on the floor under the shelf, raised 6, comes up into the shelf - the check finds the copy inside the body, and
  // it is joined to it: what is added is the disc from the floor up to the shelf, 4.
  const shelf = (makeBaseBox(40, 30, 10).translate([20, 15, 0]) as Shape3D).fuse(makeBaseBox(5, 30, 20).translate([2.5, 15, 0]) as Shape3D).fuse(makeBaseBox(30, 30, 6).translate([15, 15, 14]) as Shape3D) as Shape3D;
  const b = drawOnto(shelf, [{ pts: ring(120, (t) => [20 + 4 * Math.cos(t), 15 + 4 * Math.sin(t), 10]), closed: true }]);
  run("a disc on a floor under a shelf, raised into the shelf", b, small(b, 100), 6, Math.PI * 16 * 4, 1);
}
{
  // Into an inside corner: a floor, a wall on its right and one at its back - three squares of 6 round the corner where
  // they meet, raised 2: one piece, its creases rounded (cylinders along them, a ball at the corner), as the sink comes
  // out of the same corner by itself.
  const corner = (makeBaseBox(40, 30, 10).translate([20, 15, 0]) as Shape3D).fuse(makeBaseBox(10, 30, 30).translate([35, 15, 0]) as Shape3D).fuse(makeBaseBox(40, 10, 30).translate([20, 25, 0]) as Shape3D) as Shape3D;
  const loop: Vec3[] = [[24, 14, 10], [30, 14, 10], [30, 14, 16], [30, 20, 16], [24, 20, 16], [24, 20, 10]];
  const pts = loop.flatMap((p, i) => Array.from({ length: 20 }, (_, k) => [0, 1, 2].map((j) => p[j] + ((loop[(i + 1) % 6][j] - p[j]) * k) / 20) as Vec3));
  const b = drawOnto(corner, [{ pts, closed: true }]);
  const squares = b.faces.filter((f) => Math.abs(areaOf(f) - 36) < 0.5);
  for (const d of [2, -2]) {
    const t0 = Date.now();
    try {
      const out = raiseFaces(b, squares, d);
      const h = health(out);
      const kinds = new Set(out.faces.map((f) => f.geomType));
      const dv = h.volume - vol(b);
      check(`three squares round an inside corner, ${d > 0 ? "raised" : "sunk"} 2: one piece, sound, its corner rounded (a ball where the three meet)`, squares.length === 3 && h.healthy && kinds.has("SPHERE") && Math.abs(dv) > 150 && Math.abs(dv) < 300 && Math.sign(dv) === Math.sign(d), { squares: squares.length, healthy: h.healthy, dv: +dv.toFixed(1), kinds: [...kinds], ms: Date.now() - t0 });
    } catch (e) {
      check(`three squares round an inside corner, ${d > 0 ? "raised" : "sunk"} 2: ${String(e)}`, false);
    }
  }
}
{
  // Through the engine: Body draw a loop on the top, then Raise its disc 2 (and the block made taller after: the
  // raised disc goes with the top).
  for (const h of [20, 26]) {
    const pts = ring(300, (t): Vec3 => [20 + 6 * Math.cos(t), 15 + 6 * Math.sin(t), 20]);
    const es = fitBodyLine(pts, true, XY(), 0.02).map((p, i) => ({ id: `d${i}`, kind: "spline", points: p.points, z: p.z, closed: p.closed, mode: "fit", on: "b" }) as SketchEntity);
    const base: Feature[] = [...block("b", 40, 30, h), sketch("k", XY(), es), { id: "bd", name: "Body draw 01", type: "bodyDraw", body: "b", sketch: "k" } as Feature];
    const first = await after(base, "b");
    const info = first.r.bodies[0].faces.find((f) => Math.abs(f.area - Math.PI * 36) < 1)!;
    const ref: FaceRef = { body: "b", center: info.center, normal: info.normal, area: info.area, ...(info.step ? { step: info.step } : {}), ...(info.curve ? { curve: info.curve } : {}) };
    const { body, errors } = await after([...base, { id: "r", name: "Raise 01", type: "raise", body: "b", faces: [ref], distance: 2 } as Feature], "b");
    check(`as steps, the block ${h} high: Body draw, then Raise 2 - a disc stands on the top`, !errors.length && !!body && Math.abs(vol(body) - (40 * 30 * h + Math.PI * 36 * 2)) < 2 && health(body).healthy, { errors, v: body && vol(body) });
  }
}
done();
