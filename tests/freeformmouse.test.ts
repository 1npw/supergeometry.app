// Run: npx tsx tests/freeformmouse.test.ts - a freeform part built the way a user builds one, as a pattern for
// freeform tests: a computer mouse. A box cage shaped into the body (its bottom rim creased, so the bottom is flat),
// edited with symmetry (a hump pulled up, a thumb rest pushed out), hollowed from below, set on a base plate with a
// battery hole, a nose joined at the front and rounded where it meets the freeform, the rim rounded where the body
// meets the plate, the hole's mouth chamfered.
//
// What is checked, and how (each against something that does not go through the code under test):
// - every step builds without a word, and leaves one sound solid;
// - the freeform's volume against a fine mesh of it (a closed spline body: within 0.05 %), and against the kernel's
//   own slow measure; its two halves either side of the symmetry plane the same;
// - the hollow body against the kernel's slow measure (not against a mesh: a thin wall's mesh is out by what both
//   its skins are out, 0.9 % at 0.002 mm and still 0.2 % at 0.0005 - it comes down onto the measure as it is refined)
//   and against its skin's area times the wall;
// - exact steps exactly: the battery hole takes 18 x 40 x 3 out of the plate;
// - an edit of the cage (the top point up 6) rebuilds every step after it, sound; taken back, the model is to the
//   digit what it was, and none of it is built again (the engine keeps the version);
// - built twice from nothing, the same volumes.
import { after, bodies, check, circle, done, extrude, health, near, rect, sketch, XY } from "./kit";
import { getOC, makeBox, measureArea, type Shape3D } from "replicad";
import { measureVolume } from "../src/kernel/ocFree";
import { rebuildStats, regenerate, resetKernel } from "../src/kernel/engine";
import { boxCage, cageEdges, extrudeFaces, type Cage } from "../src/freeform/cage";
import type { EdgeRef, FaceRef, Feature, Vec3 } from "../src/doc/types";

const W = 60, L = 110, H = 36;
const ff = (id: string, cage: Cage, extra: object = {}): Feature => ({ id, name: id, type: "freeform", cage, ...extra }) as Feature;

/** The mouse's cage: a box cage, its top lowered to the front and narrowed, the front lower; the bottom rim creased. */
function mouseCage(): Cage {
  const c = boxCage([W, L, H], 2);
  const onRim = (a: number, b: number) => {
    const [p, q] = [c.verts[a], c.verts[b]];
    return p[2] < 1e-6 && q[2] < 1e-6 && ((near(Math.abs(p[0]), W / 2) && near(Math.abs(q[0]), W / 2)) || (near(Math.abs(p[1]), L / 2) && near(Math.abs(q[1]), L / 2)));
  };
  const rim = cageEdges(c).filter(([a, b]) => onRim(a, b));
  c.verts = c.verts.map(([x, y, z]): Vec3 => {
    let X = x, Z = z;
    if (z > H - 1e-6) { Z = z - (y > 0 ? 4 : -2); X = x * 0.8; }
    if (y > L / 2 - 1e-6) { Z = Z * 0.7; X = X * 0.85; }
    return [X, y, Z];
  });
  return { ...c, creases: rim };
}
/** The point at the top middle (on the symmetry plane). */
const topPoint = (c: Cage) => c.verts.reduce((best, v, i) => (near(v[0], 0) && near(v[1], 0) && (best < 0 || v[2] > c.verts[best][2]) ? i : best), -1);
const raised = (c: Cage, up: number): Cage => ({ ...c, verts: c.verts.map((v, i): Vec3 => (i === topPoint(c) ? [v[0], v[1], v[2] + up] : v)) });
/** The left side's back upper face pushed out (a thumb rest). */
function thumb(c: Cage, d: number): Cage {
  const mid = (f: number[]) => [0, 1, 2].map((k) => f.reduce((s, v) => s + c.verts[v][k], 0) / 4);
  const i = c.faces.findIndex((f) => { const m = mid(f); return m[0] < -W / 2 + 4 && m[1] < 0 && m[2] > H / 2; });
  return { ...extrudeFaces(c, [i], d)!.cage, creases: c.creases };
}

// ------------------------------------------------------------------ measures that are not the engine's own
const volume = (s: Shape3D) => measureVolume(s);
/** The kernel's slow measure, to a millionth. */
function slowVolume(s: Shape3D): number {
  const oc = getOC() as any;
  const p = new oc.GProp_GProps();
  oc.BRepGProp.VolumeProperties(s.wrapped, p, 1e-6, false, false);
  const v = p.Mass();
  p.delete();
  return v;
}
/** The volume of a mesh of the body. */
function meshVolume(s: Shape3D, tol: number): number {
  const m = s.mesh({ tolerance: tol, angularTolerance: 0.05 });
  let v = 0;
  const P = (i: number) => [m.vertices[3 * i], m.vertices[3 * i + 1], m.vertices[3 * i + 2]];
  for (let k = 0; k < m.triangles.length; k += 3) {
    const [A, B, C] = [P(m.triangles[k]), P(m.triangles[k + 1]), P(m.triangles[k + 2])];
    v += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
  }
  return v;
}
const halfVolume = (s: Shape3D, side: -1 | 1) => volume(s.clone().intersect(makeBox(side < 0 ? [-500, -500, -500] : [0, -500, -500], side < 0 ? [0, 500, 500] : [500, 500, 500]) as never) as Shape3D);
const rel = (a: number, b: number) => Math.abs(a - b) / Math.max(1e-9, Math.abs(b));

// ------------------------------------------------------------------ the build, a step at a time
const fs: Feature[] = [];
const V: Record<string, number> = {};
const bi = (r: any, id: string) => r.bodies.find((b: any) => b.id === id);
const fref = (id: string, f: any): FaceRef => ({ body: id, center: f.center, normal: f.normal, area: f.area, ...(f.step ? { step: f.step } : {}), ...(f.curve ? { curve: f.curve } : {}) });
const edgesOf = (r: any, id: string, pred: (e: any) => boolean): EdgeRef[] =>
  bi(r, id).edges.filter(pred).map((e: any) => ({ body: id, mid: e.mid, dir: e.dir, length: e.length, ...(e.steps ? { steps: e.steps } : {}), ...(e.curves ? { curves: e.curves } : {}) }));
/** The step built: no word from it, the body one sound solid. Its result, and the body. */
async function step(label: string, what: string) {
  const t = performance.now();
  const a = await after(fs, "M");
  const h = a.body && health(a.body, "M");
  V[label] = a.body ? volume(a.body) : NaN;
  check(`${what}: built without a word, one sound solid`, !a.errors.length && !!h && h.healthy && h.solids === 1, { errors: a.errors, health: h && { valid: h.valid, solids: h.solids, open: h.openEdges }, ms: Math.round(performance.now() - t) });
  return { ...a, body: a.body as Shape3D };
}

const c0 = mouseCage();
fs.push(ff("M", c0, { symmetry: { origin: [0, 0, 0], normal: [1, 0, 0] } }));
let a = await step("M", "the cage shaped into the body");
{
  const [fine, slow] = [meshVolume(a.body, 0.002), slowVolume(a.body)];
  check("  its volume: a fine mesh's within 0.05 %, the kernel's slow measure within a millionth", rel(fine, V.M) < 5e-4 && rel(slow, V.M) < 1e-6, { measured: V.M, mesh: fine, slow });
  const [l, r] = [halfVolume(a.body, -1), halfVolume(a.body, 1)];
  check("  its two halves either side of the symmetry plane the same", rel(l, r) < 1e-6 && rel(l + r, V.M) < 1e-6, { left: l, right: r });
}
const c1 = raised(c0, 8);
fs.push({ id: "E1", name: "E1", type: "freeformEdit", target: "M", patch: { cage: c1 } } as Feature);
a = await step("E1", "the top point pulled up 8 (an edit of the cage)");
check("  bigger, and still the same either side", V.E1 > V.M && rel(halfVolume(a.body, -1), halfVolume(a.body, 1)) < 1e-6, { before: V.M, after: V.E1 });
fs.push({ id: "E2", name: "E2", type: "freeformEdit", target: "M", patch: { cage: thumb(c1, 6) } } as Feature);
a = await step("E2", "a side face pushed out 6 (a thumb rest)");
check("  bigger again", V.E2 > V.E1, { before: V.E1, after: V.E2 });
const skin = measureArea(a.body);
const bottoms = bi(a.r, "M").faces.filter((f: any) => f.normal[2] < -0.999 && near(f.center[2], 0, 1e-3));
const floor = bottoms.reduce((s: number, f: any) => s + f.area, 0);
fs.push({ id: "ShM", name: "ShM", type: "shell", body: "M", faces: bottoms.map((f: any) => fref("M", f)), thickness: 1.5 } as Feature);
a = await step("ShM", "hollowed from below, a wall 1.5 thick");
{
  const slow = slowVolume(a.body);
  // (The wall: about the skin without the bottom, times 1.5 - a little less, the inside being smaller than the outside.)
  const about = (skin - floor) * 1.5;
  check("  the wall's volume: the kernel's slow measure within 0.02 %, and 85 to 100 % of the skin times the wall", rel(slow, V.ShM) < 2e-4 && V.ShM > about * 0.85 && V.ShM < about, { measured: V.ShM, slow, skinTimesWall: about });
}
const sPl = sketch("sPl", XY(-3), [rect("pl", -32, -58, 32, 58)]);
fs.push(sPl, extrude("Pl", sPl, 3, "join", { target: "M" }));
a = await step("Pl", "a base plate 64 x 116 x 3 joined under it");
check("  the plate's 22272 added (they only touch)", Math.abs(V.Pl - V.ShM - 64 * 116 * 3) < 0.05, { added: V.Pl - V.ShM });
const sBat = sketch("sBat", XY(-3), [rect("bat", -9, -30, 9, 10)]);
fs.push(sBat, extrude("Bat", sBat, 3, "cut", { target: "M" }));
a = await step("Bat", "a battery hole 18 x 40 cut through the plate");
check("  exactly 18 x 40 x 3 = 2160 taken out", Math.abs(V.Pl - V.Bat - 2160) < 1e-3, { taken: V.Pl - V.Bat });
const sNose = sketch("sNose", { origin: [0, 50, 0], xDir: [1, 0, 0], normal: [0, 1, 0] }, [circle("nc", 0, -8, 4)]);
fs.push(sNose, extrude("Nose", sNose, 12, "join", { target: "M" }));
a = await step("Nose", "a round nose joined into the freeform front");
check("  more than before, less than the whole cylinder added (part of it is in the wall)", V.Nose > V.Bat && V.Nose - V.Bat < Math.PI * 16 * 12, { added: V.Nose - V.Bat });
const noseSeam = edgesOf(a.r, "M", (e) => near(e.mid[1], 55, 0.5) && near(e.length, 12.57, 0.3) && Math.abs(e.mid[0]) > 3);
fs.push({ id: "Fn", name: "Fn", type: "fillet", edges: noseSeam, radius: 1.5 } as Feature);
a = await step("Fn", `the nose rounded 1.5 where it meets the freeform (${noseSeam.length} edges picked)`);
check("  a little added in the corner", noseSeam.length > 0 && V.Fn > V.Nose && V.Fn - V.Nose < 20, { added: V.Fn - V.Nose });
const rimEdge = edgesOf(a.r, "M", (e) => near(e.mid[2], 0, 1e-3) && near(e.mid[1], -26.35, 0.3) && e.mid[0] > 29);
fs.push({ id: "Fp", name: "Fp", type: "fillet", edges: rimEdge, radius: 1 } as Feature);
a = await step("Fp", "the rim rounded 1 where the body meets the plate (one edge picked, the smooth rim follows)");
check("  a little added along the rim", rimEdge.length === 1 && V.Fp > V.Fn && V.Fp - V.Fn < 150, { added: V.Fp - V.Fn });
const mouth = edgesOf(a.r, "M", (e) => e.type === "LINE" && near(e.mid[2], -3, 1e-3) && (near(Math.abs(e.mid[0]), 9, 1e-3) || near(e.mid[1], -30, 1e-3) || near(e.mid[1], 10, 1e-3)));
fs.push({ id: "Ch", name: "Ch", type: "chamfer", edges: mouth, radius: 0.8 } as Feature);
a = await step("Ch", "the battery hole's mouth chamfered 0.8");
// (A wedge 0.8 x 0.8 / 2 round the hole's 116 of outline, the corners a little more.)
check("  about the wedge round the hole taken off (37 to 39)", mouth.length === 4 && V.Fp - V.Ch > 37 && V.Fp - V.Ch < 39, { taken: V.Fp - V.Ch });

// ------------------------------------------------------------------ an edit, and back
const copy = (x: Feature[]) => JSON.parse(JSON.stringify(x)) as Feature[];
const built = async (x: Feature[]) => {
  const t = performance.now();
  const r = await regenerate(copy(x), true);
  const b = bodies().get("M") as Shape3D | undefined;
  return { errors: r.errors.map((e) => `${e.featureId}: ${e.message}`), v: b ? volume(b) : NaN, sound: !!b && health(b, "M").healthy, ran: rebuildStats.ran, ms: Math.round(performance.now() - t) };
};
const was = await built(fs);
const edited = copy(fs);
{
  const e2 = edited.find((f) => f.id === "E2") as unknown as { patch: { cage: Cage } };
  e2.patch.cage = raised(e2.patch.cage, 6);
}
const up = await built(edited);
check("the cage's top point up 6 more: every step after it built again, sound, the body bigger", !up.errors.length && up.sound && up.v > was.v && up.ran >= 9, up);
const back = await built(fs);
check("taken back: to the digit what it was, and no step built again", !back.errors.length && back.v === was.v && back.ran === 0, { ...back, was: was.v });

// ------------------------------------------------------------------ from nothing, again
resetKernel();
const again = await built(fs);
check("built again from nothing: the same volume to a billionth", !again.errors.length && rel(again.v, was.v) < 1e-9 && again.ran === fs.length, { ...again, was: was.v });
console.log(`  (the whole build from nothing: ${again.ms} ms)`);
done();
