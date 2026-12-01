// Run: npx tsx tests/bodydraw.test.ts - Body draw: lines drawn on a body's faces, kept as a sketch's splines through
// space and laid onto the faces by the Body draw step, which splits them. A loop on the top makes a disc a face of
// its own; over an edge, round a corner and on a cylinder's side too; the sketch on any plane; the block made taller
// afterwards, the loop still on its top. An open line is an edge in the face. Each body whole and its volume kept.
import { after, block, check, done, health, near, sketch, XY, XZ } from "./kit";
import { getOC, makeBaseBox, type Face, type Shape3D } from "replicad";
import { fitBodyLine } from "../src/sketch/bodyStroke";
import { entityWorldPolylines } from "../src/sketch/curves";
import type { Feature, PlaneDef, SketchEntity, Vec3 } from "../src/doc/types";
import { drawOnto } from "../src/kernel/wrap";
import { surfacePath, triangleAt } from "../src/sketch/surfacePath";

const ring = (n: number, f: (t: number) => Vec3) => Array.from({ length: n + 1 }, (_, i) => f((i / n) * 2 * Math.PI));
/** A line as drawn (hundreds of points), made into the sketch's splines, on body "b". */
const drawn = (pts: Vec3[], closed: boolean, plane: PlaneDef, tol = 0.02): SketchEntity[] =>
  fitBodyLine(pts, closed, plane, tol).map((p, i) => ({ id: `d${i}`, kind: "spline", points: p.points, z: p.z, closed: p.closed, mode: "fit", on: "b" }) as SketchEntity);
const steps = (es: SketchEntity[], plane: PlaneDef, h = 20): Feature[] => [...block("b", 40, 30, h), sketch("k", plane, es), { id: "bd", name: "Body draw 01", type: "bodyDraw", body: "b", sketch: "k" } as Feature];
// (Measured closely: the quick measure was a few square mm out on a cylinder's face cut along a spline.)
const area = (f: Face) => {
  const oc = getOC() as unknown as { GProp_GProps: new () => { Mass(): number; delete(): void }; BRepGProp: { SurfaceProperties(s: unknown, g: unknown, eps: number, skip: boolean): number } };
  const g = new oc.GProp_GProps();
  oc.BRepGProp.SurfaceProperties(f.wrapped, g, 1e-7, false);
  const m = g.Mass();
  g.delete();
  return m;
};
const areas = (s: Shape3D) => s.faces.map(area);

const top = ring(400, (t): Vec3 => [20 + 6 * Math.cos(t), 15 + 6 * Math.sin(t), 20]);
{
  // The fit: a few points, and the curve the sketch draws through them within the tolerance of the line.
  const es = drawn(top, true, XY());
  const curve = es.flatMap((e) => entityWorldPolylines(e, XY())[0]);
  const off = Math.max(...curve.map((q) => Math.abs(Math.hypot(q[0] - 20, q[1] - 15) - 6) + Math.abs(q[2] - 20)));
  check("a loop drawn on the top: one closed spline of a few points, on the line", es.length === 1 && es[0].kind === "spline" && es[0].closed && es[0].points.length <= 40 && off < 0.05, es.map((e) => (e.kind === "spline" ? e.points.length : 0)).concat([off]));
}
for (const [name, plane] of [["on the floor plane", XY()], ["on the front plane", XZ()], ["on a plane above it", XY(35)]] as const) {
  const { body, errors } = await after(steps(drawn(top, true, plane), plane), "b");
  const a = body ? areas(body) : [];
  check(`a loop on the top, the sketch ${name}: a disc of its own, the volume as before`, !errors.length && !!body && body.faces.length === 7 && a.some((x) => Math.abs(x - Math.PI * 36) < 0.6) && health(body).healthy && near(health(body).volume, 24000, 0.01), { errors, n: body?.faces.length, a, h: body && health(body) });
}
{
  // Over the edge between the top and the front: unfolded, a circle round (20, 0).
  const over = ring(400, (t): Vec3 => {
    const x = 20 + 6 * Math.cos(t);
    const s = 6 * Math.sin(t);
    return s >= 0 ? [x, s, 20] : [x, 0, 20 + s];
  });
  const es = drawn(over, true, XY());
  const { body, errors } = await after(steps(es, XY()), "b");
  const small = body ? areas(body).filter((x) => x < 100) : [];
  check("a loop over an edge: cut at the edge into two pieces, a half disc on each face", es.length === 2 && !errors.length && body?.faces.length === 8 && small.length === 2 && small.every((x) => Math.abs(x - Math.PI * 18) < 0.6) && health(body!).healthy, { errors, pieces: es.length, n: body?.faces.length, small });
}
{
  // Round the corner (40, 0, 20): a quarter circle on each of its three faces.
  const loop: Vec3[] = [];
  for (let i = 0; i < 150; i++) loop.push([40 - 5 * Math.cos((Math.PI / 2) * (i / 150)), 5 * Math.sin((Math.PI / 2) * (i / 150)), 20]);
  for (let i = 0; i < 150; i++) loop.push([40, 5 * Math.cos((Math.PI / 2) * (i / 150)), 20 - 5 * Math.sin((Math.PI / 2) * (i / 150))]);
  for (let i = 0; i < 150; i++) loop.push([40 - 5 * Math.sin((Math.PI / 2) * (i / 150)), 0, 20 - 5 * Math.cos((Math.PI / 2) * (i / 150))]);
  const { body, errors } = await after(steps(drawn(loop, true, XY()), XY()), "b");
  const small = body ? areas(body).filter((x) => x < 100) : [];
  check("a loop round a corner: a quarter disc on each of its three faces", !errors.length && body?.faces.length === 9 && small.length === 3 && small.every((x) => Math.abs(x - (Math.PI * 25) / 4) < 0.4) && health(body!).healthy, { errors, n: body?.faces.length, small });
}
{
  // Round the block's upright edge at (40, 30), as a drawing comes out: a few points, and a hair inside the body
  // where it goes round the edge (the nearest places on the faces either side jumped past the corner, and the loop
  // split nothing; then, cut with a narrow ribbon, the faces came out broken).
  const loop = ring(32, (t): Vec3 => {
    const s = 5 * Math.cos(t);
    const z = 10 + 5 * Math.sin(t);
    const inside = Math.max(0, 1 - Math.abs(s)) * 0.25;
    return s >= 0 ? [40 - inside, 30 - s - inside, z] : [40 + s - inside, 30 - inside, z];
  }).slice(0, -1);
  const out = drawOnto(makeBaseBox(40, 30, 20).translate([20, 15, 0]) as Shape3D, [{ pts: loop, closed: true }]);
  const small = areas(out).filter((x) => x < 100);
  check("a loop round an upright edge, drawn a hair inside it: a half disc on each face, the body sound", out.faces.length === 8 && small.length === 2 && Math.abs(small[0] + small[1] - Math.PI * 25) < 2.5 && health(out).healthy, { n: out.faces.length, small });
}
{
  // Points tapped (Body draw, Points): four round the block's top front edge, two on the top and two on the front,
  // the shortest ways over the faces between them - straight on each face, bent over the edge. The pieces from
  // point to point are fitted as they are (no smoothing: the corners at the points and over the edge stay put).
  const box = makeBaseBox(40, 30, 20).translate([20, 15, 0]) as Shape3D;
  const m = box.mesh({ tolerance: 0.01, angularTolerance: 0.1 });
  const mesh = { positions: Float32Array.from(m.vertices), indices: Uint32Array.from(m.triangles) };
  const taps: Vec3[] = [[12, 6, 20], [28, 6, 20], [28, 0, 12], [12, 0, 12]];
  const at = (q: Vec3) => ({ p: q, tri: triangleAt(mesh, q) });
  const pieces = taps.flatMap((q, i) => {
    const way = surfacePath(mesh, at(q), at(taps[(i + 1) % taps.length]))!;
    return fitBodyLine(way, false, XY(), 0.02, false);
  });
  const es = pieces.map((p, i) => ({ id: `t${i}`, kind: "spline", points: p.points, z: p.z, closed: false, mode: "fit", on: "b" }) as SketchEntity);
  const { body, errors } = await after(steps(es, XY()), "b");
  const small = body ? areas(body).filter((x) => x < 200) : [];
  // A rectangle 16 wide, 6 deep on the top and 8 down the front.
  check("points tapped round an edge: the shortest ways between them cut a rectangle on each face", !errors.length && body?.faces.length === 8 && small.length === 2 && small.some((x) => Math.abs(x - 96) < 0.5) && small.some((x) => Math.abs(x - 128) < 0.5) && health(body!).healthy, { errors, pieces: es.length, n: body?.faces.length, small });
}
{
  // Drawn on the top of a block 20 high, then the block made 26 high: the loop goes with the top (the nearest face).
  const { body, errors } = await after(steps(drawn(top, true, XY()), XY(), 26), "b");
  check("the block made taller after: the loop on its top still", !errors.length && body?.faces.length === 7 && areas(body!).some((x) => Math.abs(x - Math.PI * 36) < 0.6) && body!.faces.some((f) => near(f.center.z, 26, 1e-6) && Math.abs(area(f) - Math.PI * 36) < 0.6), { errors, n: body?.faces.length });
}
{
  const line: Vec3[] = Array.from({ length: 200 }, (_, i) => [5 + (30 * i) / 199, 5 + (20 * i) / 199, 20]);
  const { body, errors } = await after(steps(drawn(line, false, XY()), XY()), "b");
  check("an open line on the top: splits nothing off, and leaves no loose edge (the body stays closed)", !errors.length && body?.faces.length === 6 && body.edges.length === 12 && health(body).healthy, { errors, n: body?.faces.length, e: body?.edges.length });
}
{
  // Nothing of the sketch on the body (its lines taken away): the step says so.
  const { errors } = await after(steps([], XY()), "b");
  check("no line on the body any more: said", errors.length === 1 && /Nothing is drawn on this body/.test(errors[0]), errors);
}
{
  // On a cylinder's side (in two: its seam goes through the patch).
  const cyl = (await import("replicad")).makeCylinder(10, 20) as Shape3D;
  const pts = ring(300, (t): Vec3 => {
    const phi = 0.4 * Math.cos(t);
    return [10 * Math.cos(phi), 10 * Math.sin(phi), 10 + 4 * Math.sin(t)];
  });
  const lines = drawn(pts, true, XY()).map((e) => ({ pts: entityWorldPolylines(e, XY())[0].slice(0, -1), closed: true }));
  const out = drawOnto(cyl, lines);
  const patch = areas(out).filter((x) => x < 100).reduce((s, x) => s + x, 0);
  check("a loop on a cylinder's side: a patch of 16 pi", Math.abs(patch - Math.PI * 16) < 1 && health(out).healthy, { n: out.faces.length, patch });
}
{
  const t0 = performance.now();
  const box = makeBaseBox(40, 30, 20).translate([20, 15, 0]) as Shape3D;
  for (let i = 0; i < 3; i++) drawOnto(box, [{ pts: top.slice(0, -1), closed: true }]);
  const ms = (performance.now() - t0) / 3;
  check("quick enough to rebuild while drawing", ms < 1500, `${ms.toFixed(0)} ms`);
}
done();
