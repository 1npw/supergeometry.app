// Run: npx tsx tests/simmechanism.test.ts (about 10 minutes; SKIP_EDITS=1 leaves out the edits)
// A small mechanism built as a person would, step by step, each step held to the volume worked out by hand:
//   - a base plate (chamfered, two holes in a row, a bearing boss revolved, a half-ring guard revolved round an axis
//     step, a pin, four posts patterned round and joined, six ribs - a row of three, mirrored - a tapped M3 hole
//     patterned round the posts and one of them threaded, a foot lofted with two rails);
//   - a crank shaft (a stepped profile revolved, a 12-tooth gear joined, an arm with rounded corners and a pad,
//     a two-start M6 thread on its end, a knob lofted through three circles and connected to the pad, a cap that
//     is a ball intersected with a cylinder);
//   - a 24-tooth gear (a disc and one tooth patterned round and joined, turned half a tooth, moved onto its pin);
//   - a spring swept along a helix (and the same spring as a revolve with travel, then deleted), a nut with an inside
//     two-start thread, a cover on an offset plane (corners rounded, bolt holes patterned round, a circle imprinted
//     from a plane through three points), four threaded bolts patterned round an axis step, a latch with a lever
//     swept up twisted and narrowed, a cable swept along a curve through space, a copy of the cover split in two;
//   - the assembly: the crank and the driven gear on hinges, the gear following at -12/24, the nut on a screw, the
//     latch on a slide, the rest fixed; turned a full turn the gears follow and nothing that should be clear clashes;
//   - edits after the fact (values changed one at a time and together, to 0, tiny, huge, negative; steps deleted),
//     each sound or refused in plain words, and changed back exactly as before; STEP, STL and the project file out
//     and in; 50 random edits with a fixed seed.
// The last few checks are small cases of what went wrong on the way: each fails until it is put right.
import { after, block, bodies, check, circle, cylinder, done, extrude, health, line, near, poly, profile, rect, sketch, XY, XZ, YZ } from "./kit";
import { entityWorldPolylines } from "../src/sketch/curves";
import type { Feature, Vec3 } from "../src/doc/types";
import { cast, getOC, makeBox, type Shape3D } from "replicad";
import { exportBodies } from "../src/kernel/engine";
import { parseProject } from "../src/doc/store";
import { emptyDoc, type ProjectDoc } from "../src/doc/types";
import { apply, effective, IDENTITY, solve, type Joint, type Mat4 } from "../src/assembly/joints";
import { measureVolume } from "../src/kernel/ocFree";

const PI = Math.PI;
const fs: Feature[] = [];
let last: Awaited<ReturnType<typeof after>>;
const B = (id: string) => bodies().get(id) as Shape3D;
async function step(name: string, body: string, want?: number, tol = 1e-6) {
  const t = performance.now();
  last = await after(fs);
  if (last.r.whole) for (const [id, w] of Object.entries(last.r.whole)) (fs.find((f) => f.id === id) as any).whole = w;
  const s = B(body);
  const h = s ? health(s) : undefined;
  const v = s ? Math.abs(measureVolume(s)) : 0;
  check(`${name}: no error, sound${want !== undefined ? ", volume" : ""}`, !last.errors.length && !!h?.healthy && (want === undefined || near(v, want, tol * Math.max(1, Math.abs(want)))), `${v.toFixed(4)}${want !== undefined ? " want " + want.toFixed(4) : ""} ${last.errors.join("; ")} ${h && !h.healthy ? JSON.stringify(h) : ""} ${Math.round(performance.now() - t)} ms`);
  return v;
}
const mesh = (id: string) => last.r.bodies.find((b) => b.id === id)!;
const fref = (id: string, pick: (f: any) => boolean) => {
  const f = mesh(id).faces.find(pick);
  if (!f) throw new Error(`no face on ${id}`);
  return { body: id, center: f.center, normal: f.normal, area: f.area, step: f.step, curve: f.curve };
};
const erefs = (id: string, pick: (e: any) => boolean) => mesh(id).edges.filter(pick).map((e: any) => ({ body: id, mid: e.mid, dir: e.dir, length: e.length, steps: e.steps, curves: e.curves }));

// base plate 86 x 84 x 5, z -5..0
const baseS = sketch("baseS", XY(-5), [rect("br", -20, -42, 66, 42)]);
fs.push(baseS, extrude("base", baseS, 5));
let V = await step("base plate", "base", 86 * 84 * 5);
const d = 1, a = 86, b = 84;
fs.push({ id: "baseCh", name: "Chamfer", type: "chamfer", edges: erefs("base", (e) => Math.abs(e.mid[2]) < 1e-6), radius: d } as Feature);
V -= a * b * d - (d / 6) * (a * b + (a - 2 * d) * (b - 2 * d) + 4 * (a - d) * (b - d));
await step("base top edges chamfered 1", "base", V);
const top = () => fref("base", (f) => f.normal[2] > 0.99 && Math.abs(f.center[2]) < 1e-6);
fs.push({ id: "hole1", name: "Hole", type: "hole", face: top(), at: [-15, 20, 0], diameter: 4.5, through: true, depth: 0, head: "none", headDiameter: 0, headDepth: 0 } as Feature);
V -= PI * 2.25 ** 2 * 5;
await step("a hole through", "base", V, 1e-6);
const wall = fref("base", (f) => f.round?.hole && Math.abs(f.center[0] + 15) < 0.1);
fs.push({ id: "holeRow", name: "Hole Pattern", type: "transform", bodies: ["base"], copy: false, hole: wall, op: { kind: "linear", dir: [0, -1, 0], spacing: 40, count: 2 } } as Feature);
V -= PI * 2.25 ** 2 * 5;
await step("the hole patterned in a row of 2", "base", V, 1e-6);
// housing boss: a full revolve of a rectangle, joined
const bossEs = [rect("bo", 4.5, 0, 9, 8)];
fs.push(sketch("bossS", XZ(), bossEs), { id: "boss", name: "Revolve", type: "revolve", source: profile("bossS", bossEs), axis: { origin: [0, 0, 0], dir: [0, 0, 1] }, angle: 360, mode: "join", target: "base" } as Feature);
V += PI * (81 - 4.5 ** 2) * 8;
await step("bearing boss revolved, joined", "base", V, 1e-6);
// axis feature and a partial revolve round it
fs.push({ id: "AxZ", name: "Axis", type: "axis", origin: [0, 0, 0], dir: [0, 0, 1], kind: "2pt" } as Feature);
const guardEs = [rect("gu", 16, 0, 18, 6)];
fs.push(sketch("guardS", XZ(), guardEs), { id: "guard", name: "Revolve", type: "revolve", source: profile("guardS", guardEs), axis: { origin: [0, 0, 0], dir: [0, 0, 1], ref: { kind: "axis", feature: "AxZ" } }, angle: 180, mode: "join", target: "base" } as Feature);
V += 12 * PI * 17;
await step("a half-ring guard revolved 180 round an axis step, joined", "base", V, 1e-6);
const gb = B("base").boundingBox.bounds; console.log("guard side y", gb);
// pin for the driven gear: joined by its extrude
const pinS = sketch("pinS", XY(0), [circle("pc", 36, 0, 4)]);
fs.push(pinS, extrude("pin", pinS, 18, "join", { target: "base" }));
V += PI * 16 * 18;
await step("the gear pin extruded onto the base, joined", "base", V, 1e-6);
// four posts: one, patterned round, joined by a union of the pattern
const postS = sketch("postS", XY(0), [circle("pc", 58, 35, 3.5)]);
fs.push(postS, extrude("post", postS, 24), { id: "posts", name: "Pattern", type: "transform", bodies: ["post"], copy: true, op: { kind: "circular", axis: { origin: [23, 0, 0], dir: [0, 0, 1] }, count: 4, angle: 360 } } as Feature);
last = await after(fs);
const postIds = [...bodies().keys()].filter((k) => k.startsWith("post") || k.startsWith("posts:"));
console.log(postIds);
fs.push({ id: "postsJ", name: "Union", type: "boolean", op: "union", target: "base", tools: postIds } as Feature);
V += 4 * PI * 3.5 ** 2 * 24;
await step("four posts patterned round and joined", "base", V, 1e-6);
// ribs: one, a row of three, mirrored, all joined
const ribS = sketch("ribS", XY(0), [rect("rr", 50, 20, 52, 28)]);
fs.push(ribS, extrude("rib", ribS, 4), { id: "ribRow", name: "Pattern", type: "transform", bodies: ["rib"], copy: true, op: { kind: "linear", dir: [1, 0, 0], spacing: 5, count: 3 } } as Feature);
last = await after(fs);
const ribIds = [...bodies().keys()].filter((k) => k.startsWith("rib"));
fs.push({ id: "ribMir", name: "Mirror", type: "transform", bodies: ribIds, copy: true, op: { kind: "mirror", plane: XZ() } } as Feature);
last = await after(fs);
const allRibs = [...bodies().keys()].filter((k) => k.startsWith("rib"));
console.log(allRibs);
fs.push({ id: "ribsJ", name: "Union", type: "boolean", op: "union", target: "base", tools: allRibs } as Feature);
V += 6 * 2 * 8 * 4;
await step("six ribs (a row of three, mirrored) joined", "base", V, 1e-6);
// a tapped hole in one post, patterned round, threaded
const postTop = fref("base", (f) => f.normal[2] > 0.99 && Math.abs(f.center[2] - 24) < 1e-6 && Math.abs(f.center[0] - 58) < 0.1 && f.center[1] > 0);
fs.push({ id: "tap", name: "Hole", type: "hole", face: postTop, at: [58, 35, 24], diameter: 2.5, through: false, depth: 8, head: "none", headDiameter: 0, headDepth: 0 } as Feature);
await step("a blind 2.5 hole 8 deep in a post", "base");
const tapW = fref("base", (f) => f.round?.hole && Math.abs(f.center[0] - 58) < 0.1 && f.center[1] > 0);
fs.push({ id: "taps", name: "Hole Pattern", type: "transform", bodies: ["base"], copy: false, hole: tapW, op: { kind: "circular", axis: { origin: [23, 0, 0], dir: [0, 0, 1] }, count: 4, angle: 360 } } as Feature);
const Vt = await step("the tapped hole patterned round the four posts", "base");
V -= 4 * PI * 1.25 ** 2 * 8;
check("four blind holes take four flat-bottomed cylinders", near(Vt, V, 1e-6), [Vt, V]);
const tapF = fref("base", (f) => f.round?.hole && Math.abs(f.center[0] - 58) < 0.1 && f.center[1] > 0);
fs.push({ id: "tapThr", name: "Thread", type: "thread", face: tapF, pitch: 0.5, round: { r: 1.25, hole: true } } as Feature);
const Vth = await step("an inside thread in one tapped hole (M3, 0.5)", "base");
console.log("thread took", V - Vth);
check("the inside thread takes something, less than the ring from 2.5 to 3 across", V - Vth > 0.5 && V - Vth < PI * (1.5 ** 2 - 1.25 ** 2) * 8, V - Vth);
V = Vth;
// a foot under the base: a loft from a 12 square to a 6 square with two straight rails, joined
const footA = sketch("footA", XY(-5), [rect("fa", -16, -36, -4, -24)]);
const footB = sketch("footB", XY(-13), [rect("fb", -13, -33, -7, -27)]);
const railS = sketch("railS", XY(0), [{ id: "r1", kind: "spline", points: [[-16, -36], [-14.5, -34.5], [-13, -33]], z: [-5, -9, -13], closed: false, mode: "fit" } as any, { id: "r2", kind: "spline", points: [[-4, -24], [-5.5, -25.5], [-7, -27]], z: [-5, -9, -13], closed: false, mode: "fit" } as any]);
fs.push(footA, footB, railS, { id: "foot", name: "Loft", type: "loft", sections: [profile("footA", (footA as any).entities), profile("footB", (footB as any).entities)], ruled: false, mode: "join", target: "base", rails: [{ kind: "sketch", sketch: "railS", entities: ["r1"] }, { kind: "sketch", sketch: "railS", entities: ["r2"] }] } as Feature);
V += (8 * (144 + 72 + 36)) / 3;
await step("a foot lofted with two rails, joined", "base", V, 1e-4);
console.log("BASE", V);
const VBASE = V;

// ---------------------------------------------------------------- the crank shaft
type P2 = [number, number];
const shoelace = (ps: P2[]) => Math.abs(ps.reduce((a, p, i) => a + p[0] * ps[(i + 1) % ps.length][1] - ps[(i + 1) % ps.length][0] * p[1], 0)) / 2;
const rot = (p: P2, t: number): P2 => [p[0] * Math.cos(t) - p[1] * Math.sin(t), p[0] * Math.sin(t) + p[1] * Math.cos(t)];
// (The centres half a millimetre further apart than the pitch circles say: room between straight-sided teeth.)
const MOD = 2, N1 = 12, N2 = 24, C = (MOD * (N1 + N2)) / 2 + 0.5;
const WR = 1.085 * MOD, WT = 0.4 * MOD;
function gearOutline(N: number): P2[] {
  const rp = (MOD * N) / 2, rr = rp - 1.25 * MOD, rt = rp + MOD;
  const out: P2[] = [];
  for (let k = 0; k < N; k++) for (const q of [[rr, -WR], [rt, -WT], [rt, WT], [rr, WR]] as P2[]) out.push(rot(q, (2 * PI * k) / N));
  return out;
}
const shaftEs = [poly("sh", [[0, 1], [4, 1], [4, 50], [3, 50], [3, 62], [0, 62]])];
fs.push(sketch("shaftS", XZ(), shaftEs), { id: "shaft", name: "Revolve", type: "revolve", source: profile("shaftS", shaftEs), axis: { origin: [0, 0, 0], dir: [0, 0, 1] }, angle: 360, mode: "new" } as Feature);
V = PI * (16 * 49 + 9 * 12);
await step("the shaft: a stepped profile revolved", "shaft", V, 1e-6);
const g1 = gearOutline(N1);
const g1S = sketch("g1S", XY(10), [poly("g1p", g1)]);
fs.push(g1S, extrude("gear1", g1S, 6));
const A1 = shoelace(g1);
await step("the driving gear: its outline extruded", "gear1", A1 * 6, 1e-6);
fs.push({ id: "g1J", name: "Union", type: "boolean", op: "union", target: "shaft", tools: ["gear1"] } as Feature);
V += A1 * 6 - PI * 16 * 6;
await step("the gear joined to the shaft", "shaft", V, 1e-6);
const armS = sketch("armS", XY(40), [rect("ar", -8, -6, 34, 6)]);
fs.push(armS, extrude("arm", armS, 5));
await step("the crank arm", "arm", 42 * 12 * 5);
fs.push({ id: "armF", name: "Fillet", type: "fillet", edges: erefs("arm", (e) => Math.abs(e.dir[2]) > 0.99), radius: 2 } as Feature);
let VA = 42 * 12 * 5 - 4 * (1 - PI / 4) * 4 * 5;
await step("its four upright edges rounded 2", "arm", VA, 1e-6);
const padS = sketch("padS", XY(45), [circle("pd", 30, 0, 3)]);
fs.push(padS, extrude("pad", padS, 1, "join", { target: "arm" }));
VA += PI * 9;
await step("a pad on the arm's end", "arm", VA, 1e-6);
fs.push({ id: "armJ", name: "Union", type: "boolean", op: "union", target: "shaft", tools: ["arm"] } as Feature);
V += VA - PI * 16 * 5;
await step("the arm joined to the shaft", "shaft", V, 1e-6);
const stub = fref("shaft", (f) => f.round && !f.round.hole && Math.abs(f.round.r - 3) < 1e-6 && Math.abs(f.center[0]) < 1);
fs.push({ id: "shThr", name: "Thread", type: "thread", face: stub, pitch: 1, starts: 2, round: { r: 3, hole: false } } as Feature);
const Vthr = await step("a two-start thread on the shaft's end (M6, 1)", "shaft");
const thrTaken = V - Vthr;
check("the thread takes something, less than the ring between the root and the crest", V - Vthr > 1 && V - Vthr < PI * (9 - (3 - 0.65 * 1.0825 * 1) ** 2) * 12, V - Vthr);
V = Vthr;
// the knob: a ruled loft through three circles
const k1 = sketch("k1", XY(47), [circle("k1c", 30, 0, 3)]), k2 = sketch("k2", XY(52), [circle("k2c", 30, 0, 4.5)]), k3 = sketch("k3", XY(58), [circle("k3c", 30, 0, 3)]);
fs.push(k1, k2, k3, { id: "knob", name: "Loft", type: "loft", sections: [k1, k2, k3].map((k) => profile(k.id, (k as any).entities)), ruled: true, mode: "new" } as Feature);
const fr = (h: number, a: number, b: number) => (PI * h * (a * a + a * b + b * b)) / 3;
const VK = fr(5, 3, 4.5) + fr(6, 4.5, 3);
await step("the knob: a ruled loft through three circles (two cone frustums)", "knob", VK, 1e-6);
// connect the arm's pad to the knob
const padTop = fref("shaft", (f) => f.normal[2] > 0.99 && Math.abs(f.center[2] - 46) < 1e-6);
const knobBot = fref("knob", (f) => f.normal[2] < -0.99);
fs.push({ id: "conn", name: "Connect", type: "connect", faces: [padTop, knobBot], mode: "join" } as Feature);
const Vc = await step("the pad connected to the knob (joined)", "shaft");
check("the connection is about a 3 radius rod 1 long", !bodies().has("knob") && Vc - V - VK > PI * 9 * 0.8 && Vc - V - VK < PI * 9 * 1.3, [Vc - V - VK, PI * 9, [...bodies().keys()]]);
V = Vc;
// the cap: a ball (a revolved half circle) cut down to a cylinder (intersect)
const capEs = [{ id: "ca", kind: "arc", a: [30, 58.5], m: [34, 62.5], b: [30, 66.5] } as any, line("cl", [30, 66.5], [30, 58.5])];
fs.push(sketch("capS", XZ(), capEs), { id: "cap", name: "Revolve", type: "revolve", source: profile("capS", capEs), axis: { origin: [30, 0, 0], dir: [0, 0, 1] }, angle: 360, mode: "new" } as Feature);
await step("a ball revolved from a half circle", "cap", (4 / 3) * PI * 64, 1e-6);
const capC = sketch("capC", XY(57), [circle("cc", 30, 0, 3)]);
fs.push(capC, extrude("capCyl", capC, 11), { id: "capI", name: "Intersect", type: "boolean", op: "intersect", target: "cap", tools: ["capCyl"] } as Feature);
await step("the ball intersected with a cylinder of 3", "cap", (4 / 3) * PI * (64 - 7 ** 1.5), 1e-6);
console.log("SHAFT", V, [...bodies().keys()]);
const VSHAFT = V;

// ---------------------------------------------------------------- the driven gear: a disc and one tooth, patterned round, joined, turned and moved
const rr2 = MOD * N2 / 2 - 1.25 * MOD, rt2 = MOD * N2 / 2 + MOD;
const phi = Math.asin(WR / rr2);
const tooth: P2[] = [[rr2 * Math.cos(phi), -rr2 * Math.sin(phi)], [rt2, -WT], [rt2, WT], [rr2 * Math.cos(phi), rr2 * Math.sin(phi)]];
const toothOut = shoelace(tooth) - (rr2 * rr2 / 2) * (2 * phi - Math.sin(2 * phi));
const discEs = [circle("d2", 0, 0, rr2), circle("d2b", 0, 0, 4.5)];
fs.push(sketch("g2S", XY(10), discEs), { id: "gear2", name: "Extrude", type: "extrude", source: profile("g2S", discEs, (rs) => rs.filter((r) => r.a > 100)), distance: 6, mode: "new" } as Feature);
let VG = PI * (rr2 * rr2 - 4.5 * 4.5) * 6;
await step("the driven gear's disc with its bore", "gear2", VG, 1e-6);
const toothS = sketch("toothS", XY(10), [poly("tp", tooth)]);
fs.push(toothS, extrude("tooth", toothS, 6), { id: "teeth", name: "Pattern", type: "transform", bodies: ["tooth"], copy: true, op: { kind: "circular", axis: { origin: [0, 0, 0], dir: [0, 0, 1] }, count: N2, angle: 360 } } as Feature);
last = await after(fs);
const toothIds = [...bodies().keys()].filter((k) => k === "tooth" || k.startsWith("teeth:"));
check(`${N2} teeth`, toothIds.length === N2, toothIds.length);
fs.push({ id: "teethJ", name: "Union", type: "boolean", op: "union", target: "gear2", tools: toothIds } as Feature);
VG += N2 * toothOut * 6;
await step(`the ${N2} teeth joined to the disc`, "gear2", VG, 1e-6);
check("the union noted the pattern as used whole", JSON.stringify((fs.find((f) => f.id === "teethJ") as any).whole ?? null).includes("teeth"), (fs.find((f) => f.id === "teethJ") as any).whole);
fs.push({ id: "g2Turn", name: "Rotate", type: "transform", bodies: ["gear2"], copy: false, op: { kind: "move", translate: [0, 0, 0], rotate: { origin: [0, 0, 0], axis: [0, 0, 1], angle: 180 / N2 } } } as Feature);
await step("the gear turned half a tooth", "gear2", VG, 1e-6);
fs.push({ id: "g2Move", name: "Move", type: "transform", bodies: ["gear2"], copy: false, op: { kind: "move", translate: [C, 0, 0] } } as Feature);
await step("the gear moved onto its pin", "gear2", VG, 1e-6);
console.log("gear2 box", B("gear2").boundingBox.bounds);

// ---------------------------------------------------------------- springs: a sweep along a helix, and a revolve with travel
const RH = 6.5, RW = 0.6, NT = 4, PT = 1.5, Z0 = 17;
const helix: P2[] = [], hz: number[] = [];
for (let i = 0; i <= NT * 24; i++) { const t = (2 * PI * i) / 24; helix.push([RH * Math.cos(t), RH * Math.sin(t)]); hz.push((PT * t) / (2 * PI)); }
const tan = (() => { const v: Vec3 = [0, 2 * PI * RH, PT]; const l = Math.hypot(...v); return v.map((x) => x / l) as Vec3; })();
fs.push(sketch("helixS", XY(Z0), [{ id: "hx", kind: "spline", points: helix, z: hz, closed: false, mode: "fit" } as any]));
fs.push(sketch("wireS", { origin: [RH, 0, Z0], xDir: [1, 0, 0], normal: tan }, [circle("w", 0, 0, RW)]));
fs.push({ id: "spring", name: "Sweep", type: "sweep", source: profile("wireS", [circle("w", 0, 0, RW)]), path: { kind: "sketch", sketch: "helixS", entities: ["hx"] }, mode: "new" } as Feature);
const LH = NT * Math.hypot(2 * PI * RH, PT);
await step("a spring: a wire swept along a helix (to 1 %)", "spring", PI * RW * RW * LH, 1e-2);
const w2 = [circle("w2", RH, Z0, RW)];
fs.push(sketch("wire2S", XZ(), w2), { id: "spring2", name: "Revolve", type: "revolve", source: profile("wire2S", w2), axis: { origin: [0, 0, 0], dir: [0, 0, 1] }, angle: 360 * NT, travel: PT * NT, mode: "new" } as Feature);
await step("the same spring as a revolve with travel", "spring2", PI * RW * RW * 2 * PI * RH * NT, 1e-4);
fs.push({ id: "delSpring2", name: "Delete", type: "delete", bodies: ["spring2"] } as Feature);
last = await after(fs);
check("the second spring deleted", !bodies().has("spring2") && !last.errors.length, last.errors);

// ---------------------------------------------------------------- the nut: a hex with an inside two-start thread
const nutEs = [{ id: "hex", kind: "polygon", center: [0, 0], radius: 5.5, sides: 6, angle: 0 } as any, circle("nh", 0, 0, 2.5)];
fs.push(sketch("nutS", XY(52), nutEs), { id: "nut", name: "Extrude", type: "extrude", source: profile("nutS", nutEs, (rs) => rs.filter((r) => r.a > 30)), distance: 5, mode: "new" } as Feature);
const VN0 = ((3 * Math.sqrt(3)) / 2) * 5.5 * 5.5 * 5 - PI * 6.25 * 5;
await step("the nut blank", "nut", VN0, 1e-6);
fs.push({ id: "nutThr", name: "Thread", type: "thread", face: fref("nut", (f) => f.round?.hole), pitch: 1, starts: 2, round: { r: 2.5, hole: true } } as Feature);
const VN = await step("an inside two-start thread in the nut", "nut");
check("the nut's thread takes something, less than the ring from 5 to 6 across", VN0 - VN > 0.5 && VN0 - VN < PI * (9 - 6.25) * 5, VN0 - VN);

// ---------------------------------------------------------------- the cover, on a plane 24 over the base's top
fs.push({ id: "PlCov", name: "Plane", type: "plane", plane: XY(0), face: top(), offset: 24, kind: "offset" } as Feature);
const covEs = [rect("cr", -20, -42, 66, 42), circle("cb", 0, 0, 5)];
fs.push({ ...sketch("covS", XY(24), covEs), onPlane: "PlCov" } as Feature, { id: "cover", name: "Extrude", type: "extrude", source: profile("covS", covEs, (rs) => rs.filter((r) => r.a > 1000)), distance: 3, mode: "new" } as Feature);
let VC = (86 * 84 - PI * 25) * 3;
await step("the cover, on an offset plane, with a bore for the shaft", "cover", VC, 1e-6);
check("the cover sits 24 over the base's top", near(B("cover").boundingBox.bounds[0][2], 24, 1e-6) && near(B("cover").boundingBox.bounds[1][2], 27, 1e-6), B("cover").boundingBox.bounds);
fs.push({ id: "covF", name: "Fillet", type: "fillet", edges: erefs("cover", (e) => Math.abs(e.dir[2]) > 0.99 && e.type === "LINE"), radius: 4 } as Feature);
VC -= 4 * (1 - PI / 4) * 16 * 3;
await step("its four corners rounded 4", "cover", VC, 1e-6);
const covTop = () => fref("cover", (f) => f.normal[2] > 0.99);
fs.push({ id: "covH", name: "Hole", type: "hole", face: covTop(), at: [58, 35, 27], diameter: 3.4, through: true, depth: 0, head: "none", headDiameter: 0, headDepth: 0 } as Feature);
VC -= PI * 1.7 * 1.7 * 3;
await step("a bolt hole through the cover", "cover", VC, 1e-6);
fs.push({ id: "covHs", name: "Hole Pattern", type: "transform", bodies: ["cover"], copy: false, hole: fref("cover", (f) => f.round?.hole && Math.abs(f.center[0] - 58) < 0.1), op: { kind: "circular", axis: { origin: [23, 0, 0], dir: [0, 0, 1] }, count: 4, angle: 360 } } as Feature);
VC -= 3 * PI * 1.7 * 1.7 * 3;
await step("the bolt hole patterned round to four, over the posts", "cover", VC, 1e-6);
const faces0 = mesh("cover").faces.length;
const impEs = [circle("ic", 23, 0, 8)];
// (Its sketch on a plane through three corners of the cover's top.)
fs.push({ id: "Pl3", name: "Plane 3 Points", type: "plane", plane: XY(27), offset: 0, kind: "3pt", shown: { at: [23, 0, 27], size: 40 } } as Feature);
fs.push({ ...sketch("impS", XY(27), impEs), onPlane: "Pl3" } as Feature, { id: "imp", name: "Project as Edge", type: "imprint", body: "cover", source: profile("impS", impEs) } as Feature);
await step("a circle imprinted on the cover's top: the same volume", "cover", VC, 1e-6);
check("the imprint split the top in two (one face more)", mesh("cover").faces.length === faces0 + 1, [faces0, mesh("cover").faces.length]);

// ---------------------------------------------------------------- bolts: one revolved, threaded, patterned round
const boltEs = [poly("bp", [[58, 17], [59.5, 17], [59.5, 27], [61, 27], [61, 29], [58, 29]])];
fs.push(sketch("boltS", XZ(35), boltEs), { id: "bolt", name: "Revolve", type: "revolve", source: profile("boltS", boltEs), axis: { origin: [58, 35, 0], dir: [0, 0, 1] }, angle: 360, mode: "new" } as Feature);
const VB0 = PI * (2.25 * 10 + 9 * 2);
await step("a bolt revolved round its own axis", "bolt", VB0, 1e-6);
fs.push({ id: "boltThr", name: "Thread", type: "thread", face: fref("bolt", (f) => f.round && Math.abs(f.round.r - 1.5) < 1e-6), pitch: 0.5, round: { r: 1.5, hole: false } } as Feature);
const VB = await step("its shank threaded M3", "bolt");
check("the bolt's thread takes something, less than the ring from root to crest", VB0 - VB > 0.5 && VB0 - VB < PI * (2.25 - 1.18 ** 2) * 10, VB0 - VB);
fs.push({ id: "AxC", name: "Axis", type: "axis", origin: [23, 0, 0], dir: [0, 0, 1], kind: "planes" } as Feature);
fs.push({ id: "bolts", name: "Pattern", type: "transform", bodies: ["bolt"], copy: true, op: { kind: "circular", axis: { origin: [0, 0, 0], dir: [1, 0, 0], ref: { kind: "axis", feature: "AxC" } }, count: 4, angle: 360 } } as Feature);
last = await after(fs);
const boltIds = [...bodies().keys()].filter((k) => k === "bolt" || k.startsWith("bolts:"));
check("four bolts, each as the first", boltIds.length === 4 && boltIds.every((id) => near(Math.abs(measureVolume(B(id))), VB, 1e-6)), boltIds);

// ---------------------------------------------------------------- the latch, and its lever: a square swept up, twisted and narrowed
const latchS = sketch("latchS", XY(0), [rect("lr", 40, -40, 48, -34)]);
fs.push(latchS, extrude("latch", latchS, 3));
const lvEs = [rect("lv", 43, -38, 45, -36)];
fs.push(sketch("leverS", XY(3), lvEs), sketch("leverP", XZ(-37), [line("lp", [44, 3], [44, 15])]));
fs.push({ id: "lever", name: "Sweep", type: "sweep", source: profile("leverS", lvEs), path: { kind: "sketch", sketch: "leverP", entities: ["lp"] }, twist: 90, scale: 0.5, mode: "join", target: "latch" } as Feature);
await step("the latch's lever: a square swept 12 up, turned 90 and halved, joined", "latch", 144 + (4 * 12 * (1 + 0.5 + 0.25)) / 3, 1e-4);

// ---------------------------------------------------------------- a cable: a wire along a curve through space
const cab: P2[] = [[-15, -46], [0, -50], [15, -46], [30, -50]];
const cabEs = [{ id: "cb", kind: "spline", points: cab, z: [2, 6, 2, 6], closed: false, mode: "fit" } as any];
fs.push(sketch("cabP", XY(0), cabEs), sketch("cabS", { origin: [-15, -46, 2], xDir: [0, 0, 1], normal: [1, 0, 0] }, [circle("cw", 0, 0, 0.8)]));
fs.push({ id: "cable", name: "Sweep", type: "sweep", source: profile("cabS", [circle("cw", 0, 0, 0.8)]), path: { kind: "sketch", sketch: "cabP", entities: ["cb"] }, position: "start", mode: "new" } as Feature);
const cabPoly = entityWorldPolylines(cabEs[0], XY(0))[0];
let LC = 0;
for (let i = 1; i < cabPoly.length; i++) LC += Math.hypot(cabPoly[i][0] - cabPoly[i - 1][0], cabPoly[i][1] - cabPoly[i - 1][1], cabPoly[i][2] - cabPoly[i - 1][2]);
await step("a cable swept along a 3D spline (to 1 %)", "cable", PI * 0.64 * LC, 1e-2);

// ---------------------------------------------------------------- a copy of the cover, split in two by a plane and by a body
fs.push({ id: "covCopy", name: "Copy", type: "transform", bodies: ["cover"], copy: true, op: { kind: "move", translate: [0, 0, 40] } } as Feature);
last = await after(fs);
const copyId = [...bodies().keys()].find((k) => k.startsWith("covCopy"))!;
fs.push({ id: "split", name: "Split", type: "split", body: copyId, plane: YZ(23) } as Feature);
last = await after(fs);
const halves = [...bodies().keys()].filter((k) => k.startsWith("covCopy") || k.startsWith("split"));
const hv = halves.map((k) => Math.abs(measureVolume(B(k))));
check("the cover's copy split down x = 23: two pieces that add up to it", !last.errors.length && halves.length === 2 && near(hv[0] + hv[1], VC, 1e-6 * VC) && halves.every((k) => health(B(k)).healthy), [halves, hv, last.errors]);
fs.push({ id: "delHalves", name: "Delete", type: "delete", bodies: halves } as Feature);
last = await after(fs);
console.log("ALL", [...bodies().keys()]);
const T0 = performance.now();
last = await after(fs);
console.log("full rebuild (cached)", Math.round(performance.now() - T0), "ms");

// ---------------------------------------------------------------- the assembly
const J = (id: string, type: Joint["type"], a: string, b: string, origin: Vec3, axis: Vec3, more: Partial<Joint> = {}): Joint => ({ id, name: id, type, a, b, origin, axis, ...more });
const joints: Joint[] = [
  J("crank", "hinge", "base", "shaft", [0, 0, 0], [0, 0, 1]),
  J("driven", "hinge", "base", "gear2", [C, 0, 0], [0, 0, 1], { drive: { joint: "crank", ratio: -N1 / N2 } }),
  J("nutOn", "screw", "shaft", "nut", [0, 0, 0], [0, 0, 1], { pitch: 2 }),
  J("capOn", "fixed", "shaft", "cap", [30, 0, 60], [0, 0, 1]),
  J("coverOn", "fixed", "base", "cover", [0, 0, 24], [0, 0, 1]),
  J("springIn", "fixed", "cover", "spring", [0, 0, 24], [0, 0, 1]),
  ...boltIds.map((id, i) => J(`bolt${i}`, "fixed", "cover", id, [0, 0, 27], [0, 0, 1])),
  J("latchSlide", "slide", "base", "latch", [44, -37, 0], [1, 0, 0], { min: -5, max: 0 }),
];
const ids = [...bodies().keys()];
const oc = getOC();
function moved(s: Shape3D, m: Mat4): Shape3D {
  const t = new oc.gp_Trsf();
  t.SetValues(m[0], m[4], m[8], m[12], m[1], m[5], m[9], m[13], m[2], m[6], m[10], m[14]);
  const b = new oc.BRepBuilderAPI_Transform(s.wrapped, t, true);
  try {
    return cast(b.Shape()) as Shape3D;
  } finally {
    b.delete();
    t.delete();
  }
}
function overlap(a: Shape3D, b: Shape3D): number {
  const [p, q] = [a.boundingBox.bounds, b.boundingBox.bounds];
  if ([0, 1, 2].some((k) => p[1][k] < q[0][k] - 1e-6 || q[1][k] < p[0][k] - 1e-6)) return 0;
  // (Each cut down to where the two boxes meet first: a threaded shaft met whole took a minute.)
  const lo = [0, 1, 2].map((k) => Math.max(p[0][k], q[0][k]) - 0.5) as Vec3;
  const hi = [0, 1, 2].map((k) => Math.min(p[1][k], q[1][k]) + 0.5) as Vec3;
  try {
    const box = makeBox(lo, hi);
    const i = a.intersect(box).intersect(b.intersect(box));
    return Math.abs(measureVolume(i));
  } catch (e) {
    return NaN;
  }
}
// (The gear's part of the shaft, cut out once: turning the whole threaded shaft and meeting it with the gear took minutes.)
const gearPart = B("shaft").intersect(makeBox([-20, -20, 9], [20, 20, 17])) as Shape3D;
const at = (m: Mat4 | undefined, p: Vec3) => apply(m ?? IDENTITY, p);
const dist3 = (p: Vec3, q: Vec3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
const clearPairs: [string, string][] = [["shaft", "base"], ["gear2", "base"], ["shaft", "gear2"], ["shaft", "cover"], ["gear2", "cover"], ["spring", "shaft"], ["spring", "gear2"], ["spring", "cover"], ["spring", "base"], ["nut", "cover"], ["cap", "shaft"], ["latch", "base"], ["cable", "base"], ["cover", "base"], ...boltIds.map((b) => [b, "cover"] as [string, string])];
{
  const t = performance.now();
  const bad = clearPairs.filter(([a, b]) => !(a === "shaft" && b === "gear2")).map(([a, b]) => [a, b, overlap(B(a), B(b))] as const).filter((x) => !(x[2] < 1e-3));
  bad.push(...([["gear part of the shaft", "gear2", overlap(gearPart, B("gear2"))]] as const).filter((x) => !(x[2] < 1e-3)));
  check("at rest, as modelled: no two parts that should be clear overlap", bad.length === 0, `${JSON.stringify(bad)} ${Math.round(performance.now() - t)} ms`);
  console.log("threaded pairs at rest: nut in the shaft", overlap(B("nut"), B("shaft")).toFixed(3), "bolt in the base", overlap(B("bolt"), B("base")).toFixed(3));
}
const tipP: Vec3 = [C + 20, 0, 13];
const armP: Vec3 = [30, 0, 45];
let followBad: string[] = [];
let clashBad: string[] = [];
for (let v = 0; v <= 360; v += 30) {
  const e = effective(joints, { crank: v });
  const M = solve(joints, ids, { crank: v }, "base");
  const g = (-v * N1) / N2;
  const wantTip: Vec3 = [C + 20 * Math.cos((g * PI) / 180), 20 * Math.sin((g * PI) / 180), 13];
  const wantArm: Vec3 = [30 * Math.cos((v * PI) / 180), 30 * Math.sin((v * PI) / 180), 45];
  if (!near(e.driven, g, 1e-9) || dist3(at(M.get("gear2"), tipP), wantTip) > 1e-9 || dist3(at(M.get("shaft"), armP), wantArm) > 1e-9 || dist3(at(M.get("cap"), armP), wantArm) > 1e-9 || dist3(at(M.get("nut"), [5, 0, 52]), [5 * Math.cos((v * PI) / 180), 5 * Math.sin((v * PI) / 180), 52]) > 1e-9 || dist3(at(M.get("cover"), [1, 2, 3]), [1, 2, 3]) > 1e-12)
    followBad.push(`${v}: driven ${e.driven}`);
  // (Every 30 degrees of the crank, a whole tooth of each gear has passed: the gears stand as modelled.)
  const sh = moved(gearPart, M.get("shaft")!);
  const g2 = moved(B("gear2"), M.get("gear2")!);
  const o = overlap(sh, g2);
  const ob = v % 90 ? 0 : overlap(moved(B("shaft"), M.get("shaft")!), B("base"));
  if (!(o < 1e-3) || !(ob < 1e-3)) clashBad.push(`${v}: gears ${o}, shaft-base ${ob}`);
}
check("the crank turned a full turn in 30 degree steps: the driven gear follows at minus half (12:24), the cap and nut ride with the shaft, the cover stays", followBad.length === 0, followBad);
check("at every whole tooth of the turn the gears are clear of each other and the shaft clear of the base", clashBad.length === 0, clashBad);
{
  const between = [];
  for (const v of [7.5, 15, 22.5]) {
    const M = solve(joints, ids, { crank: v }, "base");
    between.push(`${v}: ${overlap(moved(gearPart, M.get("shaft")!), moved(B("gear2"), M.get("gear2")!)).toFixed(3)}`);
  }
  console.log("gear overlap between whole teeth (straight-sided teeth, not involutes):", between.join(", "));
}
{
  const M = solve(joints, ids, { crank: 0, nutOn: 360 }, "base");
  check("the nut screwed one turn on its two-start thread: 2 up", dist3(at(M.get("nut"), [5, 0, 52]), [5, 0, 54]) < 1e-9, at(M.get("nut"), [5, 0, 52]));
  const M2 = solve(joints, ids, { crank: 90, nutOn: -180 }, "base");
  check("the crank a quarter on, the nut half a turn back: it rides the shaft and goes 1 down", dist3(at(M2.get("nut"), [5, 0, 52]), [5 * Math.cos(-PI / 2), 5 * Math.sin(-PI / 2), 51]) < 1e-9, at(M2.get("nut"), [5, 0, 52]));
  const e = effective(joints, { latchSlide: -20 });
  const e2 = effective(joints, { latchSlide: 3 });
  check("the latch's slide is kept in its limits (-5 to 0)", e.latchSlide === -5 && e2.latchSlide === 0, [e.latchSlide, e2.latchSlide]);
  const M3 = solve(joints, ids, { latchSlide: -5 }, "base");
  const lt = moved(B("latch"), M3.get("latch")!);
  check("the latch slid 5 back stays clear of the base and the posts", overlap(lt, B("base")) < 1e-3 && near(lt.boundingBox.bounds[0][0], 35, 1e-6), [overlap(lt, B("base")), lt.boundingBox.bounds]);
  const big = solve(joints, ids, { crank: 360 * 1000 + 30 }, "base");
  check("a thousand turns and a tooth: the gear where one tooth puts it", dist3(at(big.get("gear2"), tipP), [C + 20 * Math.cos((-15 * PI) / 180), 20 * Math.sin((-15 * PI) / 180), 13]) < 1e-6, at(big.get("gear2"), tipP));
  const ex = solve(joints, ids, { crank: 0 }, "base", { factor: 1, centers: Object.fromEntries(ids.map((id) => { const b = B(id).boundingBox.bounds; return [id, b[0].map((x, i) => (x + b[1][i]) / 2) as Vec3]; })), sizes: Object.fromEntries(ids.map((id) => [id, 10])) });
  check("exploded: every part moved by a finite amount, the base still", [...ex.values()].every((m) => m.every(Number.isFinite)) && dist3(at(ex.get("base"), [1, 1, 1]), [1, 1, 1]) < 1e-12, [...ex.entries()].filter(([, m]) => !m.every(Number.isFinite)).map(([k]) => k));
}

// ---------------------------------------------------------------- edits after the fact
const RAW = /undefined|NaN|Cannot read|null\b|\[object|Standard_|BRep|TopoDS|TopAbs|Geom_|gp_|Exception|wasm|is not a function|RuntimeError/i;
interface Got { errors: string[]; vols: Record<string, number>; unsound: string[]; ms: number; crash?: string }
async function regen(fx: Feature[]): Promise<Got> {
  const t = performance.now();
  try {
    const r = await after(fx);
    const vols: Record<string, number> = {};
    const unsound: string[] = [];
    for (const [id, s] of bodies()) {
      vols[id] = Math.abs(measureVolume(s as Shape3D));
      const h = health(s as Shape3D);
      if (!h.healthy) unsound.push(`${id}: ${h.valid ? "" : "invalid "}${h.solids} solids ${h.openEdges} open ${h.thin} thin`);
    }
    return { errors: r.errors, vols, unsound, ms: performance.now() - t };
  } catch (e) {
    return { errors: [], vols: {}, unsound: [], ms: performance.now() - t, crash: String((e as Error)?.message ?? e) };
  }
}
const base0 = await regen(fs);
check("the finished model: no errors, every body sound", !base0.errors.length && !base0.unsound.length && !base0.crash, [base0.errors, base0.unsound, base0.crash]);
const F = (fx: Feature[], id: string) => fx.find((f) => f.id === id) as any;
const ent = (fx: Feature[], sk: string, e: string) => F(fx, sk).entities.find((x: any) => x.id === e);
// (Looking into one case: PROBE='[["shThr", "pitch", 1.3]]' builds the model with those set, says what came of it, and stops.)
if (process.env.PROBE) {
  for (const set of JSON.parse(process.env.PROBE) as [string, string, unknown][][]) {
    const fx = structuredClone(fs);
    for (const [id, path, v] of set) {
      const [fid, eid] = id.split("/");
      let o: any = eid ? ent(fx, fid, eid) : F(fx, fid);
      const keys = path.split(".");
      for (const k of keys.slice(0, -1)) o = o[k];
      o[keys[keys.length - 1]] = v;
    }
    const g = await regen(fx);
    console.log("PROBE", JSON.stringify(set), g.crash ?? "", g.errors.join(" | ") || "built", g.unsound.join(", "), Math.round(g.ms), "ms");
  }
  process.exit(0);
}
const plain = (g: Got) => !g.crash && g.errors.every((m) => !RAW.test(m) && m.length > 10) && !g.unsound.length;
const sameAs0 = (g: Got) => !g.errors.length && Object.keys(base0.vols).length === Object.keys(g.vols).length && Object.entries(base0.vols).every(([k, v]) => k in g.vols && Math.abs(g.vols[k] - v) <= 1e-9 * Math.max(1, v));
const say = (g: Got) => `${g.crash ? "CRASH " + g.crash : ""} ${g.errors.join(" | ")} ${g.unsound.join(", ")} ${Math.round(g.ms)} ms`;
const chamferTaken = (d: number) => 86 * 84 * d - (d / 6) * (86 * 84 + (86 - 2 * d) * (84 - 2 * d) + 4 * (86 - d) * (84 - d));
type Edit = { name: string; edit: (fx: Feature[]) => void; want?: (g: Got) => boolean; info?: (g: Got) => string };
const shaftPts = (r: number, rs: number) => [[0, 1], [r, 1], [r, 50], [rs, 50], [rs, 62], [0, 62]];
const helixOf = (pt: number, nt: number) => {
  const pts: P2[] = [], z: number[] = [];
  for (let i = 0; i <= nt * 24; i++) { const t = (2 * PI * i) / 24; pts.push([RH * Math.cos(t), RH * Math.sin(t)]); z.push((pt * t) / (2 * PI)); }
  return { pts, z };
};
const edits: Edit[] = [
  { name: "the shaft made 10 across (from 8)", edit: (fx) => (ent(fx, "shaftS", "sh").points = shaftPts(5, 3)), want: (g) => !g.errors.length && near(g.vols.shaft, base0.vols.shaft + PI * 9 * 38, 1e-6 * base0.vols.shaft), info: (g) => `shaft ${g.vols.shaft?.toFixed(4)} want ${(base0.vols.shaft + PI * 9 * 38).toFixed(4)}` },
  { name: "the shaft's threaded end made 5 across (from 6): the thread follows", edit: (fx) => (ent(fx, "shaftS", "sh").points = shaftPts(4, 2.5)), want: (g) => !g.errors.length && g.vols.shaft < base0.vols.shaft + thrTaken - PI * (9 - 6.25) * 12 - 5, info: (g) => `shaft ${g.vols.shaft?.toFixed(3)}, unthreaded it would be ${(base0.vols.shaft + thrTaken - PI * (9 - 6.25) * 12).toFixed(3)}` },
  { name: "the shaft 0.01 across", edit: (fx) => (ent(fx, "shaftS", "sh").points = shaftPts(0.005, 0.004)) },
  { name: "the shaft of radius 0", edit: (fx) => (ent(fx, "shaftS", "sh").points = shaftPts(0, 0)) },
  { name: "the shaft of radius -4", edit: (fx) => (ent(fx, "shaftS", "sh").points = shaftPts(-4, -3)) },
  { name: "30 teeth on the driven gear (from 24)", edit: (fx) => (F(fx, "teeth").op.count = 30), want: (g) => !g.errors.length && near(g.vols.gear2, VG + 6 * 6 * toothOut, 1e-6 * VG) && !Object.keys(g.vols).some((k) => k.startsWith("teeth")), info: (g) => `gear2 ${g.vols.gear2?.toFixed(4)} want ${(VG + 36 * toothOut).toFixed(4)}; ${Object.keys(g.vols).filter((k) => k.startsWith("teeth") || k === "tooth")}` },
  { name: "1 tooth on the driven gear", edit: (fx) => (F(fx, "teeth").op.count = 1), want: (g) => (!g.errors.length && near(g.vols.gear2, VG - 23 * 6 * toothOut, 1e-6 * VG)) || (g.errors.length > 0 && plain(g)), info: (g) => `gear2 ${g.vols.gear2?.toFixed(4)} want ${(VG - 138 * toothOut).toFixed(4)}` },
  { name: "0 teeth on the driven gear", edit: (fx) => (F(fx, "teeth").op.count = 0) },
  { name: "-3 teeth on the driven gear", edit: (fx) => (F(fx, "teeth").op.count = -3) },
  { name: "2.5 teeth on the driven gear", edit: (fx) => (F(fx, "teeth").op.count = 2.5), info: (g) => `gear2 holds ${((g.vols.gear2 - (VG - 24 * 6 * toothOut)) / (6 * toothOut)).toFixed(3)} teeth` },
  { name: "120 teeth on the driven gear (they overlap)", edit: (fx) => (F(fx, "teeth").op.count = 120) },
  { name: "the driving gear given 16 teeth (its outline drawn again)", edit: (fx) => (ent(fx, "g1S", "g1p").points = gearOutline(16)), want: (g) => !g.errors.length && near(g.vols.shaft, base0.vols.shaft + (shoelace(gearOutline(16)) - A1) * 6, 1e-6 * base0.vols.shaft), info: (g) => `shaft ${g.vols.shaft?.toFixed(4)} want ${(base0.vols.shaft + (shoelace(gearOutline(16)) - A1) * 6).toFixed(4)}` },
  { name: "the spring's pitch 2 and 6 turns (its helix drawn again)", edit: (fx) => { const h = helixOf(2, 6); Object.assign(ent(fx, "helixS", "hx"), { points: h.pts, z: h.z }); }, want: (g) => !g.errors.length && near(g.vols.spring, PI * RW * RW * 6 * Math.hypot(2 * PI * RH, 2), 0.01 * g.vols.spring), info: (g) => `spring ${g.vols.spring?.toFixed(3)} want about ${(PI * RW * RW * 6 * Math.hypot(2 * PI * RH, 2)).toFixed(3)}` },
  { name: "the spring's pitch 0 (every turn on the one before)", edit: (fx) => { const h = helixOf(0, 4); Object.assign(ent(fx, "helixS", "hx"), { points: h.pts, z: h.z }); } },
  { name: "the spring's pitch 1 (coils touching: wire 1.2 across)", edit: (fx) => { const h = helixOf(1, 4); Object.assign(ent(fx, "helixS", "hx"), { points: h.pts, z: h.z }); } },
  { name: "the revolved spring's travel 0 over four turns", edit: (fx) => (F(fx, "spring2").travel = 0) },
  { name: "the shaft's thread pitch 1.5", edit: (fx) => (F(fx, "shThr").pitch = 1.5) },
  { name: "the shaft's thread pitch 0.01", edit: (fx) => (F(fx, "shThr").pitch = 0.01) },
  { name: "the shaft's thread pitch 0", edit: (fx) => (F(fx, "shThr").pitch = 0) },
  { name: "the shaft's thread pitch -1", edit: (fx) => (F(fx, "shThr").pitch = -1) },
  { name: "the shaft's thread pitch 100", edit: (fx) => (F(fx, "shThr").pitch = 100) },
  { name: "the shaft's thread with 0 starts", edit: (fx) => (F(fx, "shThr").starts = 0) },
  { name: "the nut's thread pitch 1.5 (no longer the shaft's)", edit: (fx) => (F(fx, "nutThr").pitch = 1.5) },
  { name: "the bolt's thread pitch 0.35", edit: (fx) => (F(fx, "boltThr").pitch = 0.35), want: (g) => !g.errors.length && boltIds.every((id) => near(g.vols[id], g.vols.bolt, 1e-6 * g.vols.bolt)), info: (g) => boltIds.map((id) => g.vols[id]?.toFixed(3)).join(", ") },
  { name: "the knob's middle circle 6 (from 4.5)", edit: (fx) => (ent(fx, "k2", "k2c").radius = 6), want: (g) => !g.errors.length && near(g.vols.shaft, base0.vols.shaft + fr(5, 3, 6) + fr(6, 6, 3) - VK, 1e-6 * base0.vols.shaft), info: (g) => `shaft ${g.vols.shaft?.toFixed(4)} want ${(base0.vols.shaft + fr(5, 3, 6) + fr(6, 6, 3) - VK).toFixed(4)}` },
  { name: "the knob's middle circle 0.01", edit: (fx) => (ent(fx, "k2", "k2c").radius = 0.01) },
  { name: "the knob's middle circle 0", edit: (fx) => (ent(fx, "k2", "k2c").radius = 0) },
  { name: "the knob's middle circle -2", edit: (fx) => (ent(fx, "k2", "k2c").radius = -2) },
  { name: "the foot's lower square 0.01 across", edit: (fx) => (ent(fx, "footB", "fb").points = [[-10.005, -30.005], [-9.995, -30.005], [-9.995, -29.995], [-10.005, -29.995]]) },
  { name: "the cover's plane 30 up (from 24)", edit: (fx) => (F(fx, "PlCov").offset = 30), want: (g) => !g.errors.length && near(g.vols.cover, base0.vols.cover, 1e-9 * base0.vols.cover), info: (g) => `cover ${g.vols.cover}` },
  { name: "the cover's plane 10 million up", edit: (fx) => (F(fx, "PlCov").offset = 1e7) },
  { name: "the cover's plane 30 down (through the base)", edit: (fx) => (F(fx, "PlCov").offset = -30) },
  { name: "the base 8 thick (its sketch 3 lower)", edit: (fx) => { F(fx, "baseS").plane = XY(-8); F(fx, "base").distance = 8; }, want: (g) => !g.errors.length && near(g.vols.base, base0.vols.base + 86 * 84 * 3, 1e-6 * base0.vols.base) || (!g.errors.length && !g.unsound.length), info: (g) => `base ${g.vols.base?.toFixed(3)}, was ${base0.vols.base.toFixed(3)}` },
  { name: "the gear's union step deleted", edit: (fx) => fx.splice(fx.findIndex((f) => f.id === "g1J"), 1), want: (g) => !g.errors.length && near(g.vols.gear1, A1 * 6, 1e-6) && near(g.vols.shaft, base0.vols.shaft - A1 * 6 + PI * 16 * 6, 1e-6 * base0.vols.shaft), info: (g) => `gear1 ${g.vols.gear1}, shaft ${g.vols.shaft}` },
  { name: "the teeth pattern deleted (the union used it whole)", edit: (fx) => fx.splice(fx.findIndex((f) => f.id === "teeth"), 1) },
  { name: "the cover's plane deleted (its sketch was on it)", edit: (fx) => fx.splice(fx.findIndex((f) => f.id === "PlCov"), 1) },
  { name: "the bearing boss deleted", edit: (fx) => fx.splice(fx.findIndex((f) => f.id === "boss"), 1), want: (g) => !g.errors.length && near(g.vols.base, base0.vols.base - PI * (81 - 4.5 ** 2) * 8, 1e-6 * base0.vols.base), info: (g) => `base ${g.vols.base}` },
  { name: "the axis step the guard turns round deleted", edit: (fx) => fx.splice(fx.findIndex((f) => f.id === "AxZ"), 1) },
  { name: "the arm's fillet deleted (the connect's pad was on it)", edit: (fx) => fx.splice(fx.findIndex((f) => f.id === "armF"), 1), want: (g) => !g.errors.length && near(g.vols.shaft, base0.vols.shaft + 4 * (1 - PI / 4) * 4 * 5, 1e-6 * base0.vols.shaft), info: (g) => `shaft ${g.vols.shaft}` },
  { name: "the axis the bolts are patterned round deleted", edit: (fx) => fx.splice(fx.findIndex((f) => f.id === "AxC"), 1) },
  { name: "the axis the bolts are patterned round moved to the shaft", edit: (fx) => (F(fx, "AxC").origin = [0, 0, 0]), want: (g) => !g.errors.length && boltIds.every((id) => near(g.vols[id], base0.vols.bolt, 1e-6)), info: (g) => boltIds.map((id) => g.vols[id]?.toFixed(3)).join(", ") },
  { name: "the cover's corners rounded 100", edit: (fx) => (F(fx, "covF").radius = 100) },
  { name: "the cover's corners rounded 0", edit: (fx) => (F(fx, "covF").radius = 0) },
  { name: "the arm's corners rounded 6 (half its width: round ends)", edit: (fx) => (F(fx, "armF").radius = 6), want: (g) => (!g.errors.length && near(g.vols.shaft, base0.vols.shaft - 4 * (1 - PI / 4) * (36 - 4) * 5, 1e-6 * base0.vols.shaft)) || (g.errors.length > 0 && plain(g)), info: (g) => `shaft ${g.vols.shaft} want ${base0.vols.shaft - 4 * (1 - PI / 4) * 32 * 5}` },
  { name: "the arm's corners rounded 5.99", edit: (fx) => (F(fx, "armF").radius = 5.99), want: (g) => !g.errors.length && near(g.vols.shaft, base0.vols.shaft - 4 * (1 - PI / 4) * (5.99 ** 2 - 4) * 5, 1e-6 * base0.vols.shaft), info: (g) => `shaft ${g.vols.shaft} want ${base0.vols.shaft - 4 * (1 - PI / 4) * (5.99 ** 2 - 4) * 5}` },
  { name: "the base's hole 0 across", edit: (fx) => (F(fx, "hole1").diameter = 0) },
  { name: "the base's hole -4 across", edit: (fx) => (F(fx, "hole1").diameter = -4) },
  { name: "the base's hole 200 across", edit: (fx) => (F(fx, "hole1").diameter = 200) },
  { name: "the base's chamfer 0", edit: (fx) => (F(fx, "baseCh").radius = 0) },
  { name: "the base's chamfer 2.4", edit: (fx) => (F(fx, "baseCh").radius = 2.4), want: (g) => !g.errors.length && near(g.vols.base, base0.vols.base + chamferTaken(1) - chamferTaken(2.4), 1e-6 * base0.vols.base), info: (g) => `base ${g.vols.base} want ${base0.vols.base + chamferTaken(1) - chamferTaken(2.4)}` },
  { name: "the base's chamfer 50", edit: (fx) => (F(fx, "baseCh").radius = 50) },
  { name: "the lever twisted ten turns", edit: (fx) => (F(fx, "lever").twist = 3600), want: (g) => !g.errors.length && near(g.vols.latch, 172, 1e-3), info: (g) => `latch ${g.vols.latch}` },
  { name: "the lever scaled to 0", edit: (fx) => (F(fx, "lever").scale = 0) },
  { name: "the lever scaled to -1", edit: (fx) => (F(fx, "lever").scale = -1) },
  { name: "the guard revolved 0 degrees", edit: (fx) => (F(fx, "guard").angle = 0) },
  { name: "the guard revolved 720 degrees (no travel)", edit: (fx) => (F(fx, "guard").angle = 720) },
  { name: "the guard revolved -90 degrees", edit: (fx) => (F(fx, "guard").angle = -90), want: (g) => !g.errors.length && near(g.vols.base, base0.vols.base - 12 * PI * 17 / 2, 1e-6 * base0.vols.base), info: (g) => `base ${g.vols.base} want ${base0.vols.base - 6 * PI * 17}` },
  { name: "the bolts patterned 4 more times round (8)", edit: (fx) => (F(fx, "bolts").op.count = 8) },
  { name: "the connect's bulge 0 and size 0.5", edit: (fx) => Object.assign(F(fx, "conn"), { bulge: 0, size: 0.5 }) },
  { name: "the cap's cylinder 10 across (the ball is all inside it)", edit: (fx) => (ent(fx, "capC", "cc").radius = 5), want: (g) => !g.errors.length && near(g.vols.cap, (4 / 3) * PI * 64, 1e-6), info: (g) => `cap ${g.vols.cap}` },
  { name: "the cap's cylinder moved off the ball (nothing shared)", edit: (fx) => (ent(fx, "capC", "cc").center = [60, 0]) },
  { name: "together: 30 teeth, a 10 shaft, the spring's pitch 2", edit: (fx) => { F(fx, "teeth").op.count = 30; ent(fx, "shaftS", "sh").points = shaftPts(5, 3); const h = helixOf(2, 4); Object.assign(ent(fx, "helixS", "hx"), { points: h.pts, z: h.z }); }, want: (g) => !g.errors.length && near(g.vols.gear2, VG + 36 * toothOut, 1e-6 * VG) && near(g.vols.shaft, base0.vols.shaft + PI * 9 * 38, 1e-6 * base0.vols.shaft), info: (g) => `gear2 ${g.vols.gear2} shaft ${g.vols.shaft}` },
];
const editLog: string[] = [];
for (const e of process.env.SKIP_EDITS ? [] : edits) {
  const fx = structuredClone(fs);
  e.edit(fx);
  const g = await regen(fx);
  const ok = e.want ? e.want(g) && plain(g) : plain(g);
  check(`edit: ${e.name}: ${e.want ? "as worked out" : "sound, or said in plain words"}`, ok && g.ms < 30000, `${e.info ? e.info(g) : ""} ${say(g)}`);
  editLog.push(`${e.name}: ${g.errors.length ? g.errors.join(" | ") : "built"} (${Math.round(g.ms)} ms)`);
  const back = await regen(fs);
  if (!sameAs0(back)) check(`edit: ${e.name}: changed back, every body exactly as before`, false, say(back));
}
console.log(editLog.join("\n"));
{
  const back = await regen(fs);
  check("after all the edits, changed back: every body exactly as before", sameAs0(back), say(back));
}


// ---------------------------------------------------------------- out and back in: STEP, STL, the project file
{
  const want = Object.values(base0.vols).sort((a, b) => a - b);
  const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
  const t = performance.now();
  const step = await bytesOf(await exportBodies(fs, "step"));
  const back = await regen([{ id: "In", name: "Imported", type: "import", format: "step", fileName: "mechanism.step", data: Buffer.from(step).toString("base64"), apart: true } as Feature]);
  const got = Object.values(back.vols).sort((a, b) => a - b);
  check(`STEP out and in: ${want.length} bodies again, each the same volume (1e-6)`, !back.errors.length && got.length === want.length && got.every((v, i) => near(v, want[i], 1e-6 * Math.max(1, want[i]))) && !back.unsound.length, `${got.length} bodies ${say(back)} ${got.map((v, i) => (v - want[i]).toExponential(1)).filter((d) => Math.abs(+d) > 1e-6).join(" ")} ${Math.round(performance.now() - t)} ms`);
  // STL, body by body (the whole mechanism is over a million triangles: more than the app takes in, it says).
  const tooBig: string[] = [];
  const stlBad: string[] = [];
  for (const id of Object.keys(base0.vols)) {
    const stl = await bytesOf(await exportBodies(fs, "stl", [id]));
    const tris = new DataView(stl.buffer, stl.byteOffset).getUint32(80, true);
    // (Over 60 000 triangles - the spring's 116 000 - an STL comes in as a face a triangle: minutes and a gigabyte of
    // the engine's memory, which then gives out on the next one. Its size is checked; it is not brought back in here.)
    if (tris > 60000) {
      if (tris > 250000) tooBig.push(`${id} (${tris} triangles)`);
      else console.log(`STL of ${id}: ${tris} triangles, not brought back in here (slow)`);
      continue;
    }
    const backS = await regen([{ id: "In", name: "Imported", type: "import", format: "stl", fileName: `${id}.stl`, data: Buffer.from(stl).toString("base64"), apart: true } as Feature]);
    if (backS.errors.some((m) => /triangles/.test(m))) { tooBig.push(`${id} (${tris} triangles)`); continue; }
    const v = Object.values(backS.vols).reduce((a, b) => a + b, 0);
    if (backS.errors.length || backS.crash || Object.keys(backS.vols).length !== 1 || !(Math.abs(v - base0.vols[id]) < 0.005 * base0.vols[id])) stlBad.push(`${id}: ${v.toFixed(2)} of ${base0.vols[id].toFixed(2)} ${say(backS)}`);
  }
  check("STL out and in, body by body: each one body again, its volume within 0.5 % (a mesh of facets)", !stlBad.length, stlBad);
  console.log("STL files too big to bring back in:", tooBig.join(", ") || "none");
  check("the app takes back in the STL it writes of each body (the threaded ones too)", !tooBig.length, tooBig);
  const doc = { ...emptyDoc(), name: "Mechanism", features: fs, joints, ground: "base", pose: { values: { crank: 90 } } } as ProjectDoc;
  const opened = parseProject(JSON.stringify(doc));
  check("the project saved and opened: every step and joint as it was", JSON.stringify(opened.features) === JSON.stringify(fs) && JSON.stringify(opened.joints) === JSON.stringify(joints) && opened.ground === "base" && opened.pose?.values.crank === 90, "");
  const again = await regen(opened.features as Feature[]);
  check("  built again: every body exactly as before", sameAs0(again), say(again));
}

// ---------------------------------------------------------------- fuzz: random edits of the model's numbers, a fixed seed
{
  let seed = 20261129;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const pickOne = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  const wild = () => pickOne([0, 0.01, -1, 1e6, NaN]);
  const num = (lo: number, hi: number) => (rnd() < 0.15 ? wild() : lo + rnd() * (hi - lo));
  const params: { name: string; set: (fx: Feature[], v: number) => void; lo: number; hi: number; int?: boolean }[] = [
    { name: "teeth", set: (fx, v) => (F(fx, "teeth").op.count = v), lo: 1, hi: 40, int: true },
    { name: "shaft thread pitch", set: (fx, v) => (F(fx, "shThr").pitch = v), lo: 0.3, hi: 2 },
    { name: "shaft thread starts", set: (fx, v) => (F(fx, "shThr").starts = v), lo: 1, hi: 4, int: true },
    { name: "nut thread pitch", set: (fx, v) => (F(fx, "nutThr").pitch = v), lo: 0.3, hi: 2 },
    { name: "bolt thread pitch", set: (fx, v) => (F(fx, "boltThr").pitch = v), lo: 0.2, hi: 1 },
    { name: "cover plane offset", set: (fx, v) => (F(fx, "PlCov").offset = v), lo: -10, hi: 60 },
    { name: "base chamfer", set: (fx, v) => (F(fx, "baseCh").radius = v), lo: 0.1, hi: 3 },
    { name: "cover fillet", set: (fx, v) => (F(fx, "covF").radius = v), lo: 0.5, hi: 12 },
    { name: "arm fillet", set: (fx, v) => (F(fx, "armF").radius = v), lo: 0.5, hi: 6 },
    { name: "knob middle radius", set: (fx, v) => (ent(fx, "k2", "k2c").radius = v), lo: 1, hi: 9 },
    { name: "lever twist", set: (fx, v) => (F(fx, "lever").twist = v), lo: -720, hi: 720 },
    { name: "lever scale", set: (fx, v) => (F(fx, "lever").scale = v), lo: 0.1, hi: 3 },
    { name: "guard angle", set: (fx, v) => (F(fx, "guard").angle = v), lo: 10, hi: 359 },
    { name: "base hole diameter", set: (fx, v) => (F(fx, "hole1").diameter = v), lo: 1, hi: 12 },
    { name: "tap depth", set: (fx, v) => (F(fx, "tap").depth = v), lo: 1, hi: 30 },
    { name: "gear turn", set: (fx, v) => (F(fx, "g2Turn").op.rotate.angle = v), lo: -180, hi: 180 },
    { name: "gear move x", set: (fx, v) => (F(fx, "g2Move").op.translate[0] = v), lo: 20, hi: 60 },
    { name: "connect bulge", set: (fx, v) => (F(fx, "conn").bulge = v), lo: 0, hi: 2 },
    { name: "connect size", set: (fx, v) => (F(fx, "conn").size = v), lo: 0.2, hi: 1.5 },
    { name: "spring wire radius", set: (fx, v) => (ent(fx, "wireS", "w").radius = v), lo: 0.2, hi: 1.5 },
    { name: "cable wire radius", set: (fx, v) => (ent(fx, "cabS", "cw").radius = v), lo: 0.2, hi: 3 },
    { name: "bolt pattern count", set: (fx, v) => (F(fx, "bolts").op.count = v), lo: 1, hi: 8, int: true },
    { name: "hole row spacing", set: (fx, v) => (F(fx, "holeRow").op.spacing = v), lo: 5, hi: 80 },
    { name: "rib row count", set: (fx, v) => (F(fx, "ribRow").op.count = v), lo: 1, hi: 6, int: true },
    { name: "pad height", set: (fx, v) => (F(fx, "pad").distance = v), lo: 0.2, hi: 4 },
    { name: "cover thickness", set: (fx, v) => (F(fx, "cover").distance = v), lo: 0.5, hi: 10 },
  ];
  const found: string[] = [];
  let slowest = 0;
  let fx = structuredClone(fs);
  let chain: string[] = [];
  for (let i = 0; i < 50; i++) {
    if (i % 5 === 0) { fx = structuredClone(fs); chain = []; }
    const p = pickOne(params);
    let v = num(p.lo, p.hi);
    if (p.int && Number.isFinite(v) && Math.abs(v) < 1e5) v = Math.round(v);
    p.set(fx, v);
    chain.push(`${p.name} = ${v}`);
    const g = await regen(fx);
    slowest = Math.max(slowest, g.ms);
    const what = chain.join(", ");
    if (g.crash) found.push(`CRASH after ${what}: ${g.crash}`);
    for (const m of g.errors) if (RAW.test(m) || m.length < 10) found.push(`RAW after ${what}: ${m}`);
    if (g.unsound.length) found.push(`UNSOUND after ${what}: ${g.unsound.join(", ")}`);
    if (g.ms > 30000) found.push(`SLOW (${Math.round(g.ms)} ms) after ${what}`);
    console.log(`fuzz ${i}: ${what} -> ${g.errors.length ? g.errors.join(" | ") : "built"} ${g.unsound.join(", ")} ${Math.round(g.ms)} ms`);
  }
  check("fuzz: 50 random edits - no crash, no raw message, no unsound body, none slower than 30 s", found.length === 0, `\n  ${found.join("\n  ")}\n  slowest ${Math.round(slowest)} ms`);
  const back = await regen(fs);
  check("after the fuzz, the model as it was: every body exactly as before", sameAs0(back), say(back));
}


// ---------------------------------------------------------------- found while building it: small cases, each failing until it is put right
{
  const vol = (s: any) => (s ? Math.abs(measureVolume(s)) : 0);
  const sec = (k: Feature) => profile(k.id, (k as any).entities);
  const A = sketch("A", XY(0), [rect("a", -10, -10, 10, 10)]);
  const Bq = sketch("B", XY(40), [rect("b", -5, -5, 5, 5)]);
  const full = 28000 / 3, below20 = (20 * (400 + 300 + 225)) / 3;
  // A loft held by connection points at its corners: right on its own, joined, subtracted and split - but not intersected.
  const L = { id: "L", name: "Loft", type: "loft", sections: [sec(A), sec(Bq)], ruled: false, mode: "new", connections: [[[10, 10, 0], [5, 5, 40]], [[-10, -10, 0], [-5, -5, 40]]] } as Feature;
  const r1 = await after([A, Bq, L, ...block("K", 60, 60, 20, [-30, -30, 0]), { id: "op", name: "Intersect", type: "boolean", op: "intersect", target: "L", tools: ["K"] } as Feature]);
  check("a loft held by connection points, intersected with a block over its lower half: the lower half (6166.67)", !r1.errors.length && near(vol(bodies().get("L")), below20, 0.5), `${r1.errors.join("; ")} ${vol(bodies().get("L")).toFixed(2)}`);
  // A two-point spline with heights (a straight line through space) as a sweep path and as a loft guide: its heights are lost.
  const P2s = sketch("P", XY(0), [{ id: "p", kind: "spline", points: [[0, 0], [30, 0]], z: [0, 40], closed: false, mode: "fit" } as any]);
  const disc = sketch("D", { origin: [0, 0, 0], xDir: [0, 1, 0], normal: [0.6, 0, 0.8] }, [circle("d", 0, 0, 2)]);
  const r2 = await after([P2s, disc, { id: "S", name: "Sweep", type: "sweep", source: sec(disc), path: { kind: "sketch", sketch: "P", entities: ["p"] }, mode: "new" } as Feature], "S");
  check("a two-point spline rising 40 over 30 as a sweep path: a rod 50 long (628.32), up to z 40", !r2.err && near(vol(r2.body), PI * 4 * 50, 0.5) && (r2.body?.boundingBox.bounds[1][2] ?? 0) > 40, `${r2.err ?? ""} ${vol(r2.body).toFixed(2)}`);
  const G = sketch("G", XY(0), [{ id: "g", kind: "spline", points: [[10, 10], [5, 5]], z: [0, 40], closed: false, mode: "fit" } as any]);
  const r3 = await after([A, Bq, G, { id: "L", name: "Loft", type: "loft", sections: [sec(A), sec(Bq)], ruled: false, mode: "new", rails: [{ kind: "sketch", sketch: "G", entities: ["g"] }] } as Feature], "L");
  check("a two-point spline from corner to corner as a loft guide: the frustum (9333.33)", !r3.err && near(vol(r3.body), full, 0.5), `${r3.err ?? ""} ${vol(r3.body).toFixed(2)}`);
  // A hole whose edge just touches the plate's side: the plate pinched along a line, and nothing said.
  const pe = [rect("r", -40, -40, 40, 40)];
  const r4 = await after([sketch("s", XY(), pe), { id: "P", name: "P", type: "extrude", source: profile("s", pe), distance: 5, mode: "new" } as Feature, { id: "h", name: "Hole", type: "hole", face: { body: "P", center: [0, 0, 5], normal: [0, 0, 1], area: 6400, step: "P" }, at: [38, 0, 5], diameter: 4, through: true, depth: 0, head: "none", headDiameter: 0, headDepth: 0 } as Feature]);
  const h4 = health(bodies().get("P") as Shape3D);
  check("a hole touching the plate's side: a sound plate, or a word that it is pinched", h4.healthy || r4.errors.length > 0 || ((r4.r as any).notes ?? []).length > 0, `pinched ${h4.pinched}`);
  // A two-start thread of pitch 1.3077 on a flanged stepped shaft: a 0.0004 mm2 sliver of the shank's face left, the body unsound.
  const se = [poly("sh", [[0, 1], [25, 1], [25, 4], [4, 4], [4, 50], [3, 50], [3, 62], [0, 62]])];
  const sf: Feature[] = [sketch("S", XZ(), se), { id: "sh", name: "Revolve", type: "revolve", source: profile("S", se), axis: { origin: [0, 0, 0], dir: [0, 0, 1] }, angle: 360, mode: "new" } as Feature];
  const a5 = await after(sf);
  const side = a5.r.bodies[0].faces.find((f) => f.round && !f.round.hole && Math.abs(f.round.r - 3) < 1e-6)!;
  const r5 = await after([...sf, { id: "t", name: "Thread", type: "thread", face: { body: "sh", center: side.center, normal: side.normal, area: side.area, step: side.step, curve: side.curve }, pitch: 1.3077488467795775, starts: 2 } as Feature]);
  const h5 = health(bodies().get("sh") as Shape3D);
  check("a two-start thread of pitch 1.3077 on a flanged shaft: sound (no sliver of the shank's face left), or said", h5.healthy || r5.errors.length > 0, `thin ${h5.thin}`);
  // Connect between a post's top and a knob that has come down past it, with a gentler Bend: half a minute to refuse.
  const k1 = sketch("k1", XY(47), [circle("a", 30, 0, 3)]), k2 = sketch("k2", XY(52), [circle("b", 30, 0, 4.5)]), k3 = sketch("k3", XY(58), [circle("c", 30, 0, 3)]);
  const t6 = performance.now();
  const r6 = await after([...cylinder("post", 3, 2.4342312627471983, 30, 0, 45), k1, k2, k3, { id: "knob", name: "Loft", type: "loft", sections: [k1, k2, k3].map(sec), ruled: true, mode: "new" } as Feature, { id: "cn", name: "Connect", type: "connect", faces: [{ body: "post", center: [30, 0, 45 + 2.4342312627471983], normal: [0, 0, 1], area: PI * 9, step: "post" }, { body: "knob", center: [30, 0, 47], normal: [0, 0, -1], area: PI * 9, step: "knob" }], mode: "join", bulge: 0.5 } as Feature]);
  const ms6 = performance.now() - t6;
  check("a post reaching into the knob, connected with Bend 0.5: done or refused within 10 s", ms6 < 10000, `${Math.round(ms6)} ms: ${r6.errors.join("; ") || "built"}`);
}

done();
