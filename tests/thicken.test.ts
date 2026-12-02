// Run: npx tsx tests/thicken.test.ts - Thicken: a surface given a thickness.
// - An open surface (a Fill) becomes a solid: one way, the other, or half each way.
// - Faces of a solid: a slab on them, joined (out of the body) or cut (into it), or a body of its own. Its sides
//   stand square to the face - on a slanted neighbour that is not what Offset Face makes.
// - A curved face (a cylinder's side): thickened out and in.
// - Faces that meet at a corner: each its slab, the corner between filled. Faces apart: each its slab.
// - What can't be: 0, a solid with no faces picked.
import type { Feature, FaceRef } from "../src/doc/types";
import { after, block, bodies, check, cylinder, done, extrude, health, line, near, poly, sketch, XY, XZ } from "./kit";
import type { Shape3D } from "replicad";

const th = (extra: Record<string, unknown>): Feature => ({ id: "T", name: "Thicken", type: "thicken", ...extra }) as Feature;
const box = (s: Shape3D | undefined) => s?.boundingBox.bounds.map((p) => p.map((v) => +v.toFixed(4)));

// ---------------------------------------------------------------- an open surface
{
  const loop = sketch("b", XY(), [line("l1", [0, 0], [20, 0]), line("l2", [20, 0], [20, 20]), line("l3", [20, 20], [0, 20]), line("l4", [0, 20], [0, 0])]);
  const fill = { id: "F", name: "Fill", type: "fill", boundary: [{ kind: "sketch", sketch: "b", entities: ["l1", "l2", "l3", "l4"] }] } as Feature;
  const flat = await after([loop, fill], "F");
  check("a flat fill of 20 x 20: a surface, no solid", !flat.err && !!flat.body && !health(flat.body as Shape3D).solids, flat.err);
  const up = await after([loop, fill, th({ body: "F", thickness: 3 })], "F");
  const down = await after([loop, fill, th({ body: "F", thickness: -3 })], "F");
  const zs = [up, down].map((r) => box(r.body as Shape3D)?.map((p) => p[2]));
  check("thickened 3: a sound slab of 1200", !up.err && health(up.body as Shape3D).healthy && near(health(up.body as Shape3D).volume, 1200, 1e-3), up.err ?? health(up.body as Shape3D).volume);
  check("thickened -3: the same slab the other side of the surface", !down.err && health(down.body as Shape3D).healthy && near(health(down.body as Shape3D).volume, 1200, 1e-3) && !!zs[0] && !!zs[1] && near(Math.abs(zs[0][0] + zs[0][1] + zs[1][0] + zs[1][1]), 0, 1e-3) && near(Math.abs(zs[0][1] - zs[0][0]), 3, 1e-4), { err: down.err, zs });
  const both = await after([loop, fill, th({ body: "F", thickness: 4, both: true })], "F");
  const zb = box(both.body as Shape3D)?.map((p) => p[2]);
  check("thickened 4, both sides: 2 each way", !both.err && health(both.body as Shape3D).healthy && near(health(both.body as Shape3D).volume, 1600, 1e-3) && !!zb && near(zb[0], -2, 1e-4) && near(zb[1], 2, 1e-4), { err: both.err, zb });
  // A tented surface (a guide lifts its middle): still a sound solid, about its area times the thickness.
  const guide = sketch("g", XZ(10), [line("g1", [0, 0], [10, 6]), line("g2", [10, 6], [20, 0])]);
  const tent = { ...fill, guides: [{ kind: "sketch", sketch: "g", entities: ["g1", "g2"] }] } as Feature;
  const bent = await after([loop, guide, tent, th({ body: "F", thickness: 1 })], "F");
  const hb = bent.body && health(bent.body as Shape3D);
  check("a curved fill thickened 1: a sound solid, about its area thick", !bent.err && !!hb && hb.healthy && hb.volume > 400 && hb.volume < 520, bent.err ?? hb?.volume);
  const zero = await after([loop, fill, th({ body: "F", thickness: 0 })], "F");
  check("thickened 0: refused, in words", !!zero.err && /more or less than 0/.test(zero.err), zero.err);
}

// ---------------------------------------------------------------- faces of a solid
{
  const base = block("E", 40, 30, 10);
  const top: FaceRef = { body: "E", center: [20, 15, 10], normal: [0, 0, 1], area: 1200 } as FaceRef;
  const side: FaceRef = { body: "E", center: [40, 15, 5], normal: [1, 0, 0], area: 300 } as FaceRef;
  const add = await after([...base, th({ body: "E", faces: [top], thickness: 2 })], "E");
  check("a block's top thickened 2: joined, 2 taller", !add.err && health(add.body as Shape3D).healthy && near(health(add.body as Shape3D).volume, 40 * 30 * 12, 1e-3) && health(add.body as Shape3D).faces === 6, add.err ?? health(add.body as Shape3D));
  const cut = await after([...base, th({ body: "E", faces: [top], thickness: -2 })], "E");
  check("thickened -2: cut, 2 lower", !cut.err && health(cut.body as Shape3D).healthy && near(health(cut.body as Shape3D).volume, 40 * 30 * 8, 1e-3), cut.err ?? health(cut.body as Shape3D).volume);
  const own = await after([...base, th({ body: "E", faces: [top], thickness: 2, newBody: true })], "E");
  const plate = bodies().get("T") as Shape3D | undefined;
  check("as a body of its own: the block as it was, and a plate of 2400 on it", !own.err && near(health(own.body as Shape3D).volume, 12000, 1e-3) && !!plate && health(plate).healthy && near(health(plate).volume, 2400, 1e-3) && near(box(plate)![0][2], 10, 1e-4), own.err ?? box(plate));
  const two = await after([...base, th({ body: "E", faces: [top, side], thickness: 2 })], "E");
  const h2 = two.body && health(two.body as Shape3D);
  // (The two slabs, and the corner between them filled to where their outsides meet: 2 x 2 x 30.)
  check("the top and a side that touches it, 2: one sound body, bigger by both slabs and the corner between", !two.err && !!h2 && h2.healthy && near(h2.volume, 12000 + 2400 + 600 + 120, 1e-3) && h2.faces === 6, two.err ?? h2);
  const far: FaceRef = { body: "E", center: [20, 15, 0], normal: [0, 0, -1], area: 1200 } as FaceRef;
  const apart = await after([...base, th({ body: "E", faces: [top, far], thickness: 2 })], "E");
  check("the top and the bottom (they do not touch), 2: both, 4 taller", !apart.err && near(health(apart.body as Shape3D).volume, 40 * 30 * 14, 1e-3), apart.err);
  const none = await after([...base, th({ body: "E", thickness: 2 })], "E");
  check("a solid with no face picked: refused, and what to do", !!none.err && /solid already/.test(none.err), none.err);
}
{
  // A wedge: its slanted face thickened 2 stands square to the slant - its sides do not carry on along the walls.
  const s = sketch("s", XZ(), [poly("w", [[0, 0], [40, 0], [0, 30]])]);
  const base = [s, extrude("E", s, 20)];
  const a0 = await after(base, "E");
  const slant = a0.r.bodies[0].faces.find((f) => Math.abs(f.normal[0] - 0.6) < 1e-6)!;
  const ref = { body: "E", center: slant.center, normal: slant.normal, area: slant.area } as FaceRef;
  const a = await after([...base, th({ body: "E", faces: [ref], thickness: 2 })], "E");
  const h = a.body && health(a.body as Shape3D);
  // (The slant is 50 x 20: a slab of 2000 on it, all of it outside the wedge.)
  check("a wedge's slant thickened 2: a slab of 50 x 20 x 2 square to it, joined", !!slant && !a.err && !!h && h.healthy && near(h.volume, 12000 + 2000, 1e-2), a.err ?? h?.volume);
}
{
  // A cylinder's side: out 1 (radius 11) and in 1 (radius 9).
  const base = cylinder("E", 10, 20);
  const a0 = await after(base, "E");
  const wall = a0.r.bodies[0].faces.find((f) => f.type === "CYLINDRE")!;
  const ref = { body: "E", center: wall.center, normal: wall.normal, area: wall.area } as FaceRef;
  const out = await after([...base, th({ body: "E", faces: [ref], thickness: 1 })], "E");
  const inn = await after([...base, th({ body: "E", faces: [ref], thickness: -1 })], "E");
  const [ho, hi] = [out.body && health(out.body as Shape3D), inn.body && health(inn.body as Shape3D)];
  check("a cylinder's side thickened 1: radius 11", !out.err && !!ho && ho.healthy && near(ho.volume, Math.PI * 121 * 20, 0.5), out.err ?? ho?.volume);
  check("thickened -1: radius 9", !inn.err && !!hi && hi.healthy && near(hi.volume, Math.PI * 81 * 20, 0.5), inn.err ?? hi?.volume);
}
done();
