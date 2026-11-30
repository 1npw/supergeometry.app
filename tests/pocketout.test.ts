// Run: npx tsx tests/pocketout.test.ts - a pocket's floor pulled back out of the body with Add (Offset Face, auto or
// Add): flush with the top, the plain block again; past it, the pocket filled and a boss of the floor's shape standing
// out, one body. (The floor moved on its own came apart past the walls' end: refused, only New and Union did it.)
// The pocket is an ellipse boss's top pushed down through the boss into the block, so its walls are the boss's side
// carried on - close to, not exactly, where a straight push from the floor puts its sides.
import opencascade from "replicad-opencascadejs";
import { measureVolume, setOC } from "replicad";
import { debugBodies, regenerate, shapeValid } from "../src/kernel/engine";
import { arrangement, regionRef } from "../src/sketch/regions";
import type { Feature, PlaneDef, SketchEntity } from "../src/doc/types";

setOC(await (opencascade as unknown as () => Promise<any>)());
let failed = 0;
const check = (name: string, ok: boolean, info: unknown = "") => {
  if (!ok) failed++;
  console.log(ok ? "ok  " : "FAIL", name, typeof info === "string" ? info : JSON.stringify(info));
};

const XY: PlaneDef = { origin: [0, 0, 0], xDir: [1, 0, 0], normal: [0, 0, 1] };
const TOP: PlaneDef = { origin: [0, 0, 100], xDir: [1, 0, 0], normal: [0, 0, 1] };
const sk = (id: string, plane: PlaneDef, es: SketchEntity[]) => ({ id, name: id, type: "sketch", plane, entities: es }) as Feature;
const ex = (id: string, s: string, es: SketchEntity[], d: number, mode: string) =>
  ({ id, name: id, type: "extrude", source: { kind: "profile", sketch: s, regions: arrangement(es as any).regions.map(regionRef) }, distance: d, mode, byDirection: true, separate: true, ...(mode === "new" ? {} : { target: "A" }) }) as unknown as Feature;
const offset = (id: string, f: any, d: number, mode: string) =>
  ({ id, name: id, type: "extrude", source: { kind: "face", face: { body: "A", center: f.center, normal: f.normal, area: f.area, step: f.step, curve: f.curve } }, distance: d, mode, byDirection: true, separate: true, target: "A" }) as unknown as Feature;
const base: SketchEntity[] = [{ id: "b", kind: "rect", center: [0, 0], w: 300, h: 300, rotation: 0 }];
const ell: SketchEntity[] = [{ id: "e", kind: "ellipse", center: [0, 0], rx: 80, ry: 30, rotation: 0 } as unknown as SketchEntity];
const feats: Feature[] = [sk("s0", XY, base), ex("A", "s0", base, 100, "new"), sk("s1", TOP, ell), ex("B", "s1", ell, 36, "auto")];
const r0: any = await regenerate(feats);
const top = r0.bodies[0].faces.find((f: any) => Math.abs(f.center[2] - 136) < 1e-6);
const cut = offset("O", top, -105, "auto");
const r1: any = await regenerate([...feats, cut]);
const floor = r1.bodies[0].faces.find((f: any) => Math.abs(f.center[2] - 31) < 1e-6);
check("the boss's top pushed 105 into the block: a pocket, its floor at 31", !r1.errors.length && !!floor, r1.errors);

const body = () => debugBodies().get("A")!;
for (const [d, mode] of [[69, "auto"], [69, "join"]] as const) {
  const r: any = await regenerate([...feats, cut, offset("P", floor, d, mode)]);
  const v = Math.abs(measureVolume(body()));
  check(`floor pulled ${d} (${mode}): flush, the plain block`, !r.errors.length && r.bodies.length === 1 && r.bodies[0].faces.length === 6 && Math.abs(v - 300 * 300 * 100) < 1, { errors: r.errors, faces: r.bodies[0]?.faces.length, v });
}
for (const [d, mode] of [[80, "auto"], [120, "join"]] as const) {
  const r: any = await regenerate([...feats, cut, offset("P", floor, d, mode)]);
  const fs = r.bodies[0]?.faces ?? [];
  const tops = fs.filter((f: any) => f.type === "PLANE" && Math.abs(f.center[2] - (31 + d)) < 1e-6);
  const side = fs.filter((f: any) => f.type !== "PLANE");
  check(`floor pulled ${d} (${mode}): the pocket filled, a boss ${d - 69} tall on top, one body`, !r.errors.length && r.bodies.length === 1 && fs.length === 8 && tops.length === 1 && side.length === 1 && shapeValid(body()), { errors: r.errors, faces: fs.map((f: any) => f.type) });
}
{
  const r: any = await regenerate([...feats, cut, offset("P", floor, 30, "auto")]);
  check("floor pulled 30 (still inside): the pocket shallower, as before", !r.errors.length && r.bodies[0].faces.some((f: any) => Math.abs(f.center[2] - 61) < 1e-6), r.errors);
}
// A tilted ellipse pocket cut into the block's side, beside the boss on top: its floor pulled out flush and past.
// (Where the push starts was looked for again after the pocket was filled - the floor gone, a face of the boss found
// instead: "Only flat faces can be used here".)
{
  const SIDE: PlaneDef = { origin: [-150, 0, 0], xDir: [0, -1, 0], normal: [-1, 0, 0] };
  const tilted: SketchEntity[] = [{ id: "t", kind: "ellipse", center: [-50, 35], rx: 28.284271247461902, ry: 21.213203435596427, rotation: -Math.PI / 4 } as unknown as SketchEntity];
  const side: Feature[] = [...feats, sk("s2", SIDE, tilted), ex("E", "s2", tilted, -33, "auto")];
  const rs: any = await regenerate(side);
  const fl = rs.bodies[0].faces.find((f: any) => Math.abs(f.center[0] + 117) < 1e-6);
  for (const d of [33, 69]) {
    const r: any = await regenerate([...side, offset("P", fl, d, "auto")]);
    const fs = r.bodies[0]?.faces ?? [];
    const out = fs.filter((f: any) => f.type === "PLANE" && Math.abs(f.center[0] + 117 + d) < 1e-6);
    check(`side pocket's floor pulled ${d}: ${d === 33 ? "flush, the side plain again" : "a boss on the side"}, the top boss kept`, !r.errors.length && r.bodies.length === 1 && fs.length === (d === 33 ? 8 : 10) && out.length === 1 && shapeValid(body()), { errors: r.errors, faces: fs.length });
  }
}
// A tilted ellipse pocket in the front, its floor pulled out 72 (46 past the face), then the new top pushed back 19.
// (The floor moved on its own went through without coming apart, but kept the pocket's old wall inside the body,
// beside the new side: pushed back, those two left slivers on the boss.)
{
  const FRONT: PlaneDef = { origin: [0, -150, 0], xDir: [1, 0, 0], normal: [0, -1, 0] };
  const tilted: SketchEntity[] = [{ id: "f", kind: "ellipse", center: [30, 50], rx: 36.05551275463989, ry: 12.480754415067654, rotation: -0.5880026035475675 } as unknown as SketchEntity];
  const front: Feature[] = [sk("s0", XY, base), ex("A", "s0", base, 100, "new"), sk("s3", FRONT, tilted), ex("F", "s3", tilted, -26, "auto")];
  const rf: any = await regenerate(front);
  const fl = rf.bodies[0].faces.find((f: any) => Math.abs(f.center[1] + 124) < 1e-6);
  const out = offset("P", fl, 72, "auto");
  const r4: any = await regenerate([...front, out]);
  const f4 = r4.bodies[0]?.faces ?? [];
  check("front pocket's floor pulled 72: one side, no wall left inside", !r4.errors.length && f4.length === 8 && f4.filter((f: any) => f.type !== "PLANE").length === 1, { errors: r4.errors, faces: f4.map((f: any) => f.type) });
  const top4 = f4.find((f: any) => Math.abs(f.center[1] + 196) < 1e-6);
  for (const [d, n] of [[-19, 8], [-46, 6]] as const) {
    const r5: any = await regenerate([...front, out, offset("Q", top4, d, "auto")]);
    const f5 = r5.bodies[0]?.faces ?? [];
    check(`its top pushed back ${-d}: ${n === 6 ? "the plain block" : "a shorter boss"}, no slivers`, !r5.errors.length && f5.length === n && f5.every((f: any) => f.area > 1), { errors: r5.errors, faces: f5.map((f: any) => `${f.type} ${Math.round(f.area)}`) });
  }
}
// All of it on one block, then a thin tilted ellipse pocket on the right, its floor pulled out 80 (52 past the face)
// and the new top pushed back 16. (Moved on its own, thin strips of the old side were left at the ellipse's tip, and
// the top grew; and a step whose pick of that top was made while this one failed - the top still at 202 - took one of
// those strips for it.)
{
  const tilted = (id: string, c: [number, number], rx: number, ry: number, rot: number) => [{ id, kind: "ellipse", center: c, rx, ry, rotation: rot } as unknown as SketchEntity];
  const SIDE: PlaneDef = { origin: [-150, 0, 0], xDir: [0, -1, 0], normal: [-1, 0, 0] };
  const FRONT: PlaneDef = { origin: [0, -150, 0], xDir: [1, 0, 0], normal: [0, -1, 0] };
  const RIGHT: PlaneDef = { origin: [150, 0, 0], xDir: [0, 1, 0], normal: [1, 0, 0] };
  const e1 = tilted("t", [-50, 35], 28.284271247461902, 21.213203435596427, -Math.PI / 4);
  const e2 = tilted("f", [30, 50], 36.05551275463989, 12.480754415067654, -0.5880026035475675);
  const e3 = tilted("r", [70, 45], 44.721359549995796, 8.944271909999157, -0.4636476090008061);
  let all: Feature[] = [...feats, cut, offset("P", floor, 80, "auto")];
  const step = async (more: Feature[], find: (f: any) => boolean) => {
    all = [...all, ...more];
    const r: any = await regenerate(all);
    return { r, face: r.bodies[0]?.faces.find(find) };
  };
  const a = await step([sk("s2", SIDE, e1), ex("E", "s2", e1, -33, "auto")], (f) => Math.abs(f.center[0] + 117) < 1e-6);
  const b = await step([offset("Q", a.face, 69, "auto"), sk("s3", FRONT, e2), ex("F", "s3", e2, -26, "auto")], (f) => Math.abs(f.center[1] + 124) < 1e-6);
  const c = await step([offset("R", b.face, 72, "auto")], (f) => Math.abs(f.center[1] + 196) < 1e-6);
  const d = await step([offset("S", c.face, -19, "auto"), sk("s4", RIGHT, e3), ex("G", "s4", e3, -28, "auto")], (f) => Math.abs(f.center[0] - 122) < 1e-6);
  const e = await step([offset("T", d.face, 80, "auto")], (f) => Math.abs(f.center[0] - 202) < 1e-6);
  check("right pocket's floor pulled 80: a boss, its top at 202", !e.r.errors.length && !!e.face, e.r.errors);
  const before = e.r.bodies[0].faces.length;
  const g = await step([offset("U", e.face, -16, "auto")], (f) => Math.abs(f.center[0] - 186) < 1e-6);
  const fg = g.r.bodies[0]?.faces ?? [];
  check("its top pushed back 16: the same faces, no strips, the top as big as it was", !g.r.errors.length && fg.length === before && fg.every((f: any) => f.area > 1) && Math.abs(g.face?.area - e.face.area) < 0.1, { errors: g.r.errors, faces: fg.map((f: any) => `${f.type} ${Math.round(f.area)}`) });
  const h = await step([offset("V", e.face, -32, "auto")], (f) => Math.abs(f.center[0] - 154) < 1e-6);
  const fh = h.r.bodies[0]?.faces ?? [];
  check("then 32 more, picked while the top was still at 202: the top, at 154", !h.r.errors.length && !!h.face && fh.length === before && fh.every((f: any) => f.area > 1), { errors: h.r.errors, faces: fh.map((f: any) => `${f.type} ${Math.round(f.center[0])} ${Math.round(f.area)}`) });
}
console.log(failed ? `${failed} FAILED` : "all ok");
process.exit(failed ? 1 : 0);
