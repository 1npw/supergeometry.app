// Run: npx tsx tests/bodydrawshape.test.ts - A Body draw line on a flat face is a curve of its sketch: with the outline
// of the body's faces on the sketch's plane (the engine gives the sketch it), a line from one corner of a block's top
// to the opposite one makes two triangle shapes, 600 each, to extrude like any sketch shape - one pulled up 5 adds
// 3000, and the block stays sound. A line on another face (off the sketch's plane) makes no shape; nor does the
// outline come without a line on the plane.
import { after, block, check, done, health, XY } from "./kit";
import { regenerate } from "../src/kernel/engine";
import { arrangement, regionRef } from "../src/sketch/regions";
import type { Feature, SketchEntity, Vec3 } from "../src/doc/types";

// The Body draw sketch on the block's top (its plane through a point of it, as Body draw takes it from the first tap).
const top = XY(20);
const straight = (id: string, a: Vec3, b: Vec3): SketchEntity => ({ id, kind: "spline", points: [[a[0], a[1]], [b[0], b[1]]], z: [a[2] - 20, b[2] - 20], closed: false, mode: "fit", on: "b" }) as SketchEntity;
const sk = (es: SketchEntity[]): Feature => ({ id: "k", name: "Sketch 02", type: "sketch", plane: top, entities: es }) as Feature;
const step = { id: "bd", name: "Body draw 01", type: "bodyDraw", body: "b", sketch: "k" } as Feature;
const shapes = async (es: SketchEntity[]) => {
  const r = await regenerate([...block("b", 40, 30, 20), sk(es), step]);
  const boundary = r.sketchBoundaries["k"] ?? [];
  return { r, boundary, regions: arrangement([...es, ...boundary]).regions };
};

{
  const es = [straight("d", [0, 0, 20], [40, 30, 20])];
  const { r, boundary, regions } = await shapes(es);
  const areas = regions.map((g) => +g.area.toFixed(3)).sort((a, b) => a - b);
  check("a line corner to corner on the top: the sketch has the top's outline, and two triangle shapes of 600", !r.errors.length && boundary.length === 4 && areas.length === 2 && areas.every((a) => Math.abs(a - 600) < 1e-3), { errors: r.errors, boundary: boundary.length, areas });
  // One of them extruded 5, up off the top (the shape on the right of the line, from (0, 0) to (40, 30): x > y * 4/3) -
  // on the body its line is drawn on, as the app names it (targetOf: as for a sketch drawn on the face), Auto: joined.
  const pick = regions.find((g) => g.centroid[0] > (g.centroid[1] * 4) / 3)!;
  const ext = { id: "e", name: "Extrude 02", type: "extrude", source: { kind: "profile", sketch: "k", regions: [regionRef(pick)] }, distance: 5, mode: "auto", target: "b" } as Feature;
  const { body, errors } = await after([...block("b", 40, 30, 20), sk(es), step, ext], "b");
  const h = body && health(body);
  check("that triangle extruded 5: the block grows by 3000, sound", !errors.length && !!h && h.healthy && Math.abs(h.volume - (24000 + 3000)) < 1e-3, { errors, v: h?.volume });
}
{
  // A V: two lines from the top's front corners to its middle - a triangle of 300 between them and the front edge.
  const es = [straight("a", [0, 0, 20], [20, 15, 20]), straight("b", [20, 15, 20], [40, 0, 20])];
  const { regions } = await shapes(es);
  const areas = regions.map((g) => +g.area.toFixed(3)).sort((a, b) => a - b);
  check("two lines, corner - middle - corner: a triangle of 300 with the front edge, and the rest 900", areas.length === 2 && Math.abs(areas[0] - 300) < 1e-3 && Math.abs(areas[1] - 900) < 1e-3, { areas });
}
{
  // A line on the front face (off the top's plane): no outline, no shape.
  const es = [straight("f", [0, 0, 0], [40, 0, 20])];
  const { boundary, regions } = await shapes(es);
  check("a line on another face only: no outline for the sketch, no shape", boundary.length === 0 && regions.length === 0, { boundary: boundary.length, regions: regions.length });
}
done();
