// Run: npx tsx tests/bodydrawline.test.ts - 3D Sketch's lines: straight between points tapped on a body (a spline
// through two points, with heights), a wireframe - the body is left as it is. Four of them round a 16 x 12 square on a
// block's top (the sketch's plane through it) make a shape of 192 to extrude: pulled up 5 it adds 960, one with the
// block. One from the top down to the front face, through the block, changes nothing and is no error; nor does an open
// run of them. A loop over two faces (not flat) makes no shape.
import { after, block, check, done, health, XY } from "./kit";
import { regenerate } from "../src/kernel/engine";
import { arrangement, regionRef } from "../src/sketch/regions";
import type { Feature, SketchEntity, Vec3 } from "../src/doc/types";

// The block 40 x 30 x 20 from the origin; the sketch on its top (as 3D Sketch takes it from the first line), so a
// point's height off the plane is its z less 20.
const top = XY(20);
const straight = (id: string, a: Vec3, b: Vec3): SketchEntity => ({ id, kind: "spline", points: [[a[0], a[1]], [b[0], b[1]]], z: [a[2] - 20, b[2] - 20], closed: false, mode: "fit", on: "b" }) as SketchEntity;
const sk = (es: SketchEntity[]): Feature => ({ id: "k", name: "Sketch 02", type: "sketch", plane: top, entities: es }) as Feature;
const loop = (pts: Vec3[]) => pts.map((p, i) => straight(`s${i}`, p, pts[(i + 1) % pts.length]));
const shapes = async (es: SketchEntity[]) => {
  const r = await regenerate([...block("b", 40, 30, 20), sk(es)]);
  return { r, regions: arrangement([...es, ...(r.sketchBoundaries["k"] ?? [])]).regions };
};

{
  const es = loop([[12, 10, 20], [28, 10, 20], [28, 22, 20], [12, 22, 20]]);
  const { r, regions } = await shapes(es);
  const faces = r.bodies[0]?.faces.length;
  const sq = regions.find((g) => Math.abs(g.area - 192) < 1e-3);
  check("four lines round a square on the top: the block as it was (6 faces), and a shape of 16 x 12", !r.errors.length && faces === 6 && !!sq, { errors: r.errors, faces, areas: regions.map((g) => +g.area.toFixed(3)) });
  const ext = { id: "e", name: "Extrude 02", type: "extrude", source: { kind: "profile", sketch: "k", regions: [regionRef(sq!)] }, distance: 5, mode: "auto", target: "b" } as Feature;
  const { body, errors } = await after([...block("b", 40, 30, 20), sk(es), ext], "b");
  const h = body && health(body);
  check("that square pulled up 5: +960, one sound body", !errors.length && !!h && h.healthy && Math.abs(h.volume - (24000 + 960)) < 1e-3, { errors, v: h?.volume });
}
{
  const { r } = await shapes([straight("x", [20, 10, 20], [20, 0, 8])]);
  check("a line from the top down to the front face (through the block): the block as it was, no error", !r.errors.length && r.bodies[0].faces.length === 6, { errors: r.errors, faces: r.bodies[0].faces.length });
}
{
  const es = [straight("a", [12, 10, 20], [28, 10, 20]), straight("b", [28, 10, 20], [28, 22, 20]), straight("c", [28, 22, 20], [12, 22, 20]), straight("d", [12, 22, 20], [12, 0, 10])];
  const { r, regions } = await shapes(es);
  check("an open run on the top, ended through the block: no shape of it, no error", !r.errors.length && r.bodies[0].faces.length === 6 && !regions.some((g) => Math.abs(g.area - 192) < 1), { errors: r.errors, areas: regions.map((g) => +g.area.toFixed(3)) });
}
{
  // Round the block's front top edge: two corners on the top, two down the front - not flat.
  const { r, regions } = await shapes(loop([[10, 10, 20], [30, 10, 20], [30, 0, 10], [10, 0, 10]]));
  // (A piece of it lies on the top: the top's own outline comes with it, a shape of its own as on any sketch on a face.)
  check("a loop over two faces (not flat): no shape of it (only the top's own outline), no error", !r.errors.length && regions.every((g) => Math.abs(g.area - 1200) < 1e-3), { errors: r.errors, areas: regions.map((g) => +g.area.toFixed(3)) });
}
done();
