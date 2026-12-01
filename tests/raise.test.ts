// Run: npx tsx tests/raise.test.ts - Raise / Sink: faces picked on a body moved out from it by a distance, square to
// them everywhere, the body grown to them (or in, the body cut back). A disc Body draw cut on a block's top raised and
// sunk; two half discs over the block's edge raised as one piece, the corner over the edge filled, and sunk; a patch
// on a cylinder's side; a whole face raised (sunk: Move Face's work, said). Then the same through the engine, as steps: Body draw, then Raise.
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
  // Raised: both halves, and the corner over the edge between them filled (2 x 2 along the 12 of edge).
  run("two half discs over an edge, one piece", b, halves, 2, Math.PI * 18 * 2 * 2 + 48, 3);
  // Sunk: both halves, less the corner inside the edge they share (1 x 1 along 12).
  run("two half discs over an edge, one piece", b, halves, -1, -(Math.PI * 18 * 2 - 12), 2);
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
