// Run: npx tsx tests/bodydrawline.test.ts - Body draw's Line: straight lines through space between points tapped (a
// spline through two points, with heights). On one flat face a straight line lies on it and cuts it: four of them round
// a 16 x 12 square on a block's top cut out a patch of 192. One from the top down to the front face goes through the
// block - it cuts nothing (taken onto the faces it would cut a way nobody drew), and is no error. Mixed with lines
// that are on the faces, those still cut.
import { after, block, check, done, health, sketch, XY } from "./kit";
import type { Feature, SketchEntity, Vec3 } from "../src/doc/types";

// The block 40 x 30 x 20 from the origin; the sketch on the floor (XY), so a point's height is its z.
const straight = (id: string, a: Vec3, b: Vec3): SketchEntity => ({ id, kind: "spline", points: [[a[0], a[1]], [b[0], b[1]]], z: [a[2], b[2]], closed: false, mode: "fit", on: "b" }) as SketchEntity;
const step = { id: "bd", name: "Body draw 01", type: "bodyDraw", body: "b", sketch: "k" } as Feature;
const faces = (es: SketchEntity[]) => after([...block("b", 40, 30, 20), sketch("k", XY(), es), step], "b");
const topAreas = (r: Awaited<ReturnType<typeof faces>>) => r.r.bodies[0].faces.filter((f) => f.normal[2] > 0.99 && Math.abs(f.center[2] - 20) < 1e-6).map((f) => +f.area.toFixed(3));

{
  const sq: Vec3[] = [[12, 10, 20], [28, 10, 20], [28, 22, 20], [12, 22, 20]];
  const r = await faces(sq.map((p, i) => straight(`s${i}`, p, sq[(i + 1) % 4])));
  const tops = topAreas(r);
  // (The cut takes each corner a hair round - its band along the line turns there - as Points' lines are cut too:
  // 191.86, not 192.)
  check("four straight lines round a square on the top: a patch of 16 x 12 cut out", !r.errors.length && tops.some((a) => Math.abs(a - 192) < 0.5) && tops.some((a) => Math.abs(a - (1200 - 192)) < 0.5) && health(r.body!).healthy, { errors: r.errors, tops });
}
{
  const r = await faces([straight("x", [20, 10, 20], [20, 0, 8])]);
  check("a straight line from the top down to the front face (through the block): cuts nothing, no error", !r.errors.length && r.r.bodies[0].faces.length === 6, { errors: r.errors, faces: r.r.bodies[0].faces.length });
}
{
  // Three sides on the top, the fourth corner joined by a line through the block to the front: the three on the top
  // cut nothing either (a line that doesn't close a loop cuts nothing) - and nothing goes wrong.
  const r = await faces([straight("a", [12, 10, 20], [28, 10, 20]), straight("b", [28, 10, 20], [28, 22, 20]), straight("c", [28, 22, 20], [12, 22, 20]), straight("d", [12, 22, 20], [12, 0, 10])]);
  check("an open run on the top, ended through the block: no patch, no error", !r.errors.length && r.r.bodies[0].faces.length === 6, { errors: r.errors, faces: r.r.bodies[0].faces.length });
}
done();
