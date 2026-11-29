// Run: npx tsx tests/toolstress.test.ts
// Other tools at their edges, each with an exact answer: a split along many planes (the pieces add up), along a
// plane on a face; a hole's head wider than the face or deeper than the body; a shell as thick as half the
// body; extrudes that taper to a point, lean past upright, start inside the body, go both ways.
import { regenerate } from "../src/kernel/engine";
import type { Feature, PlaneDef, Vec3 } from "../src/doc/types";
import { after, block, bodies, check, circle, done, extrude, health, near, rect, sketch, volume, XY } from "./kit";

const PI = Math.PI;
const faceRef = (body: string, f: any) => ({ body, center: f.center, normal: f.normal, area: f.area, step: f.step, curve: f.curve });
const sane = (a: any) => (!!a.err && a.err.length > 3 && !/undefined|NaN|null|\[object/.test(a.err)) || (!a.err && !!a.body && health(a.body).healthy);
const cube = block("B", 40, 40, 40);
const V = 64000;
const total = () => [...bodies().values()].reduce((s, b) => s + volume(b), 0);
const pl = (origin: Vec3, normal: Vec3, xDir: Vec3): PlaneDef => ({ origin, normal, xDir });

// ---------------------------------------------------------------- split
{
  const planes = [10, 20, 30].map((x) => pl([x, 0, 0], [1, 0, 0], [0, 1, 0]));
  const a = await after([...cube, { id: "S", name: "S", type: "split", body: "B", plane: planes[0], planes: planes.slice(1) } as Feature]);
  check("a cube split by three planes at once: four slices, adding up", !a.err && a.r.bodies.length === 4 && near(total(), V, 1e-6), `${a.r.bodies.length} ${total()} ${a.errors}`);
  const cross = [pl([20, 0, 0], [1, 0, 0], [0, 1, 0]), pl([0, 20, 0], [0, 1, 0], [1, 0, 0]), pl([0, 0, 20], [0, 0, 1], [1, 0, 0])];
  const b = await after([...cube, { id: "S", name: "S", type: "split", body: "B", plane: cross[0], planes: cross.slice(1) } as Feature]);
  check("split by three planes across one another: eight cubes of 20", !b.err && b.r.bodies.length === 8 && [...bodies().values()].every((s) => near(volume(s), 8000, 1e-6)), `${b.r.bodies.length} ${b.errors}`);
  const c = await after([...cube, { id: "S", name: "S", type: "split", body: "B", plane: pl([40, 0, 0], [1, 0, 0], [0, 1, 0]) } as Feature]);
  check("split along a plane lying on its face: refused in words, or the cube whole", sane(c) && (!!c.err || (c.r.bodies.length === 1 && near(total(), V, 1e-6))), `${c.err} ${c.r.bodies.length}`);
  const d = await after([...cube, { id: "S", name: "S", type: "split", body: "B", plane: pl([100, 0, 0], [1, 0, 0], [0, 1, 0]) } as Feature]);
  check("split along a plane that misses it: refused in words", !!d.err && sane(d), d.err);
  const e = await after([...cube, { id: "S", name: "S", type: "split", body: "B", plane: pl([20, 20, 20], [1, 1, 1], [1, -1, 0]) } as Feature]);
  check("split through two opposite corners' middle, slanted: two halves of 32000", !e.err && e.r.bodies.length === 2 && [...bodies().values()].every((s) => near(volume(s), 32000, 1e-5)), `${[...bodies().values()].map(volume)} ${e.errors}`);
  const f = await after([...cube, { id: "S", name: "S", type: "split", body: "B", plane: pl([20, 0, 0], [1, 0, 0], [0, 1, 0]), planes: [pl([20, 0, 0], [1, 0, 0], [0, 1, 0])] } as Feature]);
  check("the same plane twice: two halves", !f.err && f.r.bodies.length === 2 && near(total(), V, 1e-6), `${f.r.bodies.length} ${f.errors}`);
  const g = await after([...cube, { id: "S", name: "S", type: "split", body: "B", plane: pl([20, 0, 0], [0, 0, 0], [0, 1, 0]) } as Feature]);
  check("a plane with no direction: refused, saying so", !!g.err && /no direction/.test(g.err), g.err);
}

// ---------------------------------------------------------------- hole
{
  const r: any = await regenerate(cube);
  const top = faceRef("B", r.bodies[0].faces.find((f: any) => f.normal[2] > 0.99));
  const hole = (more: Record<string, unknown>): Feature => ({ id: "H", name: "H", type: "hole", face: top, at: [20, 20, 40], diameter: 5, through: false, depth: 10, head: "none", headDiameter: 9, headDepth: 3, ...more }) as Feature;
  const cb = await after([...cube, hole({ head: "counterbore" })], "B");
  check("a counterbored hole: 9 across 3 deep, then 5 across to 10", !cb.err && near(volume(cb.body), V - PI * 20.25 * 3 - PI * 6.25 * 7, 1e-4), `${V - volume(cb.body)} ${PI * 20.25 * 3 + PI * 6.25 * 7} ${cb.errors}`);
  const cs = await after([...cube, hole({ head: "countersink", through: true })], "B");
  // A 90 degree cone from 9 across at the top down to 5: 2 deep.
  const cone = (PI * 2 * (4.5 * 4.5 + 4.5 * 2.5 + 2.5 * 2.5)) / 3;
  check("a countersunk hole through: the cone 2 deep, the shaft the rest of the way", !cs.err && near(volume(cs.body), V - cone - PI * 6.25 * 38, 1e-4), `${V - volume(cs.body)} ${cone + PI * 6.25 * 38} ${cs.errors}`);
  const wide = await after([...cube, hole({ head: "counterbore", headDiameter: 60 })], "B");
  check("a counterbore wider than the cube: refused in words, or a sound solid", sane(wide), `${wide.err} ${V - volume(wide.body)}`);
  const deepHead = await after([...cube, hole({ head: "counterbore", headDepth: 50 })], "B");
  check("a counterbore deeper than the cube: refused in words, or a sound solid", sane(deepHead), `${deepHead.err} ${V - volume(deepHead.body)}`);
  const narrowHead = await after([...cube, hole({ head: "counterbore", headDiameter: 4 })], "B");
  check("a head narrower than its hole: refused in words, or a plain hole", sane(narrowHead), `${narrowHead.err} ${V - volume(narrowHead.body)}`);
  const deep = await after([...cube, hole({ depth: 60 })], "B");
  check("a hole deeper than the cube: through it", !deep.err && near(volume(deep.body), V - PI * 6.25 * 40, 1e-4) && health(deep.body!).healthy, `${V - volume(deep.body)} ${deep.errors}`);
  const edge = await after([...cube, hole({ at: [40, 20, 40] })], "B");
  check("a hole on the very edge of the face: half a hole, a sound solid (or refused in words)", sane(edge) && (!!edge.err || near(volume(edge.body), V - PI * 6.25 * 10 / 2, 1e-4)), `${edge.err} ${V - volume(edge.body)}`);
  const off = await after([...cube, hole({ at: [80, 20, 40] })], "B");
  check("a hole off the face: refused in words", !!off.err && sane(off), off.err);
  const zero = await after([...cube, hole({ diameter: 0 })], "B");
  check("a hole 0 across: refused in words", !!zero.err && sane(zero), zero.err);
}

// ---------------------------------------------------------------- shell
{
  const r: any = await regenerate(cube);
  const top = faceRef("B", r.bodies[0].faces.find((f: any) => f.normal[2] > 0.99));
  const shell = (t: number, faces = [top]): Feature => ({ id: "Sh", name: "Sh", type: "shell", body: "B", faces, thickness: t }) as Feature;
  const a = await after([...cube, shell(2)], "B");
  check("a cube shelled 2 thick, open at the top", !a.err && near(volume(a.body), V - 36 * 36 * 38, 1e-4), `${V - volume(a.body)} ${a.errors}`);
  const b = await after([...cube, shell(19.9)], "B");
  check("shelled 19.9 thick (all but a hair of the room): a sound solid", !b.err && near(volume(b.body), V - 0.2 * 0.2 * 20.1, 1e-3) && health(b.body!).healthy, `${V - volume(b.body)} ${b.errors}`);
  const z = await after([...cube, shell(0)], "B");
  check("shelled 0 thick: refused at once, in words (it ran on for over 20 minutes)", !!z.err && /more than 0/.test(z.err), z.err);
  for (const t of [20, 25, -2, 1e-7]) {
    const c = await after([...cube, shell(t)], "B");
    check(`shelled ${t} thick: refused in words, or a sound solid`, sane(c), `${c.err} ${V - volume(c.body)}`);
  }
  const closed = await after([...cube, shell(2, [])], "B");
  check("shelled with no face open: a hollow cube, its room inside", !closed.err && near(volume(closed.body), V - 36 * 36 * 36, 1e-4), `${V - volume(closed.body)} ${closed.errors}`);
}

// ---------------------------------------------------------------- extrude
{
  const sq = sketch("q", XY(), [rect("r", 0, 0, 10, 10)]);
  const point = await after([sq, extrude("E", sq, 30, "new", { taper: 0 })], "E");
  // (To a point is to a fiftieth of a percent of the size: the far end 0.02 across - near enough.)
  check("tapered to a point: a pyramid of 1000, near enough", sane(point) && (!!point.err || near(volume(point.body), 1000, 3)), `${point.err} ${volume(point.body)}`);
  const tiny = await after([sq, extrude("E", sq, 30, "new", { taper: 1e-6 })], "E");
  check("tapered to a millionth: as good as a pyramid", sane(tiny) && (!!tiny.err || near(volume(tiny.body), 1000, 3)), `${tiny.err} ${volume(tiny.body)}`);
  const grow = await after([sq, extrude("E", sq, 30, "new", { taper: 2 })], "E");
  check("tapered out to twice the size: a frustum 10 to 20 across", !grow.err && near(volume(grow.body), (30 * (100 + 200 + 400)) / 3, 1e-4), `${volume(grow.body)} ${grow.errors}`);
  const neg = await after([sq, extrude("E", sq, 30, "new", { taper: -1 })], "E");
  check("a taper below 0: refused in words, or a sound solid", sane(neg), `${neg.err} ${volume(neg.body)}`);
  const lean = await after([sq, extrude("E", sq, 30, "new", { draft: 5 })], "E");
  const t = 30 * Math.tan((5 * PI) / 180);
  const top = 10 - 2 * t;
  check("leaning in 5 degrees: a frustum", !lean.err && near(volume(lean.body), (30 * (100 + 10 * top + top * top)) / 3, 1e-4), `${volume(lean.body)} ${lean.errors}`);
  const meet = await after([sq, extrude("E", sq, 30, "new", { draft: 45 })], "E");
  check("leaning in 45 degrees for 30 (the sides would cross at 5): refused in words, or a sound solid", sane(meet), `${meet.err} ${volume(meet.body)}`);
  const flat = await after([sq, extrude("E", sq, 30, "new", { draft: 90 })], "E");
  check("leaning 90 degrees: refused in words", !!flat.err && sane(flat), `${flat.err} ${volume(flat.body)}`);
  const both = await after([sq, extrude("E", sq, 15, "new", { symmetric: true })], "E");
  check("both ways, 15 each: 30 tall, from -15", !both.err && near(volume(both.body), 3000, 1e-6) && near(both.body!.boundingBox.bounds[0][2], -15, 1e-9), `${volume(both.body)} ${both.errors}`);
  const bothDraft = await after([sq, extrude("E", sq, 15, "new", { symmetric: true, draft: 10 })], "E");
  const t2 = 15 * Math.tan((10 * PI) / 180);
  const s2 = 10 - 2 * t2;
  const bothNeg = await after([sq, extrude("E", sq, -15, "new", { symmetric: true, draft: 10 })], "E");
  check("... the distance typed below 0: the same", !bothNeg.err && near(volume(bothNeg.body), 2 * (15 * (100 + 10 * s2 + s2 * s2)) / 3, 1e-4), `${volume(bothNeg.body)} ${bothNeg.errors}`);
  check("both ways and leaning in: two frustums back to back", !bothDraft.err && near(volume(bothDraft.body), 2 * (15 * (100 + 10 * s2 + s2 * s2)) / 3, 1e-4), `${volume(bothDraft.body)} ${bothDraft.errors}`);
  const start = await after([sq, extrude("E", sq, 10, "new", { start: 5 })], "E");
  check("starting 5 off the sketch: from 5 to 15", !start.err && near(start.body!.boundingBox.bounds[0][2], 5, 1e-9) && near(volume(start.body), 1000, 1e-6), `${start.body?.boundingBox.bounds} ${start.errors}`);
  const huge = await after([sq, extrude("E", sq, 1e6)], "E");
  check("a kilometre long: as asked", !huge.err && near(volume(huge.body), 1e8, 1), `${volume(huge.body)} ${huge.errors}`);
  const hair = await after([sq, extrude("E", sq, 1e-5)], "E");
  check("a hundred-thousandth thick: refused in words, or as asked", sane(hair), `${hair.err} ${volume(hair.body)}`);
  const ring = sketch("q", XY(), [circle("o", 0, 0, 10), circle("i", 0, 0, 10 - 1e-4)]);
  const thinRing = await after([ring, extrude("E", ring, 10)], "E");
  check("the ring between two circles a ten-thousandth apart: a sound solid, or refused in words", sane(thinRing), `${thinRing.err} ${thinRing.r.bodies.length}`);
}
done();
