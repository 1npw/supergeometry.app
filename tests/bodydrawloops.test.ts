// Run: npx tsx tests/bodydrawloops.test.ts - 3D Sketch lines lying flat together off the sketch's plane close shapes
// there too (loop planes). On a 40 x 30 x 20 block, the sketch on its top: a triangle down the front face (40 x 20,
// one side along the top's edge) is a shape of 400 on the front's plane, facing out of the block; extruded 5 as a new
// body, 2000 in front of it. The four edges round the right face: a shape of 600, facing +x. A slanted rectangle
// through the block (two corners on the top, two down the front): 20 x 14.14. Lines round two faces that are not flat
// together: no plane. A line added on the triangle's plane later: the extrude still finds its shape.
import { after, block, check, done, health, XY } from "./kit";
import { regenerate } from "../src/kernel/engine";
import { arrangement, regionRef } from "../src/sketch/regions";
import type { Feature, SketchEntity, Vec3 } from "../src/doc/types";

const top = XY(20);
let n = 0;
const straight = (a: Vec3, b: Vec3): SketchEntity => ({ id: `l${n++}`, kind: "spline", points: [[a[0], a[1]], [b[0], b[1]]], z: [a[2] - 20, b[2] - 20], closed: false, mode: "fit", on: "b" }) as SketchEntity;
const loop = (pts: Vec3[]) => pts.map((p, i) => straight(p, pts[(i + 1) % pts.length]));
const sk = (es: SketchEntity[]): Feature => ({ id: "k", name: "Sketch 02", type: "sketch", plane: top, entities: es }) as Feature;
const planesOf = async (es: SketchEntity[]) => {
  const r = await regenerate([...block("b", 40, 30, 20), sk(es)]);
  const loops = Object.entries(r.loops ?? {}).map(([id, lines]) => ({ id, normal: r.sketchPlanes[id].normal.map((v) => +v.toFixed(6)), regions: arrangement(lines).regions }));
  return { r, loops };
};

{
  const tri = loop([[0, 0, 20], [40, 0, 20], [40, 0, 0]]);
  const { r, loops } = await planesOf(tri);
  const front = loops.find((l) => Math.abs(l.normal[1]) > 0.99);
  check("a triangle down the front face: one loop plane, facing out of the block (-y), a shape of 400", !r.errors.length && loops.length === 1 && !!front && front.normal[1] < 0 && front.regions.length === 1 && Math.abs(front.regions[0].area - 400) < 1e-6, { errors: r.errors, loops: loops.map((l) => ({ id: l.id, n: l.normal, a: l.regions.map((g) => g.area) })) });
  const ext = { id: "e", name: "Extrude 02", type: "extrude", source: { kind: "profile", sketch: front!.id, regions: [regionRef(front!.regions[0])] }, distance: 5, mode: "new" } as Feature;
  const { r: r2, errors } = await after([...block("b", 40, 30, 20), sk(tri), ext], "b");
  const made = r2.bodies.find((b) => b.id === "e");
  const h = await import("./kit").then((k) => k.bodies().get("e"));
  const hh = h && health(h);
  check("that triangle extruded 5 as a new body: 2000, in front of the block (y from -5 to 0)", !errors.length && !!made && !!hh && hh.healthy && Math.abs(hh.volume - 2000) < 1e-3 && Math.abs(h!.boundingBox.bounds[0][1] + 5) < 1e-6 && Math.abs(h!.boundingBox.bounds[1][1]) < 1e-6, { errors, v: hh?.volume, box: h?.boundingBox.bounds });
  // A line added on the same plane (from the bottom corner along the front's bottom edge, and back up): the shape is
  // still found by the extrude, the same 2000.
  const more = [...tri, straight([40, 0, 0], [0, 0, 0]), straight([0, 0, 0], [0, 0, 20])];
  const { errors: e3 } = await after([...block("b", 40, 30, 20), sk(more), ext], "b");
  const h3 = (await import("./kit")).bodies().get("e");
  check("lines added on that plane later: the extrude still finds the triangle (2000)", !e3.length && !!h3 && Math.abs(health(h3).volume - 2000) < 1e-3, { errors: e3, v: h3 && health(h3).volume });
}
{
  const { r, loops } = await planesOf(loop([[40, 0, 20], [40, 30, 20], [40, 30, 0], [40, 0, 0]]));
  check("the four edges round the right face: a loop plane facing +x, a shape of 600", !r.errors.length && loops.length === 1 && loops[0].normal[0] > 0.99 && loops[0].regions.length === 1 && Math.abs(loops[0].regions[0].area - 600) < 1e-6, { errors: r.errors, loops: loops.map((l) => ({ n: l.normal, a: l.regions.map((g) => g.area) })) });
}
{
  const { r, loops } = await planesOf(loop([[10, 10, 20], [30, 10, 20], [30, 0, 10], [10, 0, 10]]));
  check("a slanted rectangle through the block: a shape of 20 x 14.14", !r.errors.length && loops.length === 1 && Math.abs(loops[0].regions[0].area - 20 * Math.SQRT2 * 10) < 1e-6, { errors: r.errors, loops: loops.map((l) => ({ n: l.normal, a: l.regions.map((g) => g.area) })) });
}
{
  const { r, loops } = await planesOf(loop([[10, 10, 20], [30, 10, 20], [30, 0, 10], [10, 0, 5]]));
  check("a loop round two faces, not flat: no loop plane", !r.errors.length && loops.length === 0, { errors: r.errors, loops: loops.length });
}
done();
