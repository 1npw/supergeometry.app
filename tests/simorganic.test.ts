// Run: npx tsx tests/simorganic.test.ts [build | rim | io | edits | fuzz] [fuzz count] [seed]
//
// A computer mouse built the way a user would build it, freeform and exact
// modelling mixed: a box cage shaped into the body (its bottom rim creased so
// the bottom is flat, edited with symmetry: a hump pulled up, a thumb rest
// pushed out of a side face), hollowed from below, set on a base plate with a
// battery hole, a nose joined at the front and rounded where it meets the
// freeform, the rim rounded where the body meets the plate, the hole's mouth
// chamfered, the plate's side moved and its bottom put on another plane; a
// wheel with ridges wrapped round it; a side button whose face is made
// freeform, mirrored to the other side; grip dots in a row; a button plate
// (a sheet with a thickness) split down the middle; a palm pad (a sheet
// filled to the ground, then hollowed); a cable stub bridged to the nose,
// its end scaled; a cable swept along a spline; a strain relief lofted from
// a spline ring with a hole; a fillet taken off again; a fill over a saddle.
//
// Then: exports read back in (STEP, STL, 3MF, OBJ, glTF, with repair and
// with the mesh's rounds found), early values changed one at a time and
// together, to extremes and back, middle steps deleted, and a seeded fuzz.
// Each part runs in a process of its own: the kernel keeps what it uses.
import opencascade from "replicad-opencascadejs";
import { getOC, makeBox, measureArea, setOC, type Shape3D } from "replicad";
import { after, bodies, check, circle, done, extrude, health, near, profile, rect, sketch, XY, XZ, YZ } from "./kit";
import { measureVolume } from "../src/kernel/ocFree";
import { boxCage, boundaryEdges, cageEdges, extrudeFaces, planeCage, refineCage, type Cage } from "../src/freeform/cage";
import { faceCage } from "../src/freeform/faceGrid";
import { exportBodies, resetKernel } from "../src/kernel/engine";
import { glb, read3mf } from "../src/io/formats";
import { exportThreeMF } from "../src/io/threemf";
import { gltfTriangles, stlOfTriangles } from "../src/io/moreFormats";
import type { EdgeRef, FaceRef, Feature, SketchEntity, Vec3 } from "../src/doc/types";

const PARTS = ["build", "rim", "io", "edits", "fuzz"];
const PART = process.argv[2];
if (!PART) {
  const { spawnSync } = await import("node:child_process");
  let bad = 0;
  for (const part of PARTS) bad |= spawnSync(process.execPath, [...process.execArgv, process.argv[1], part], { stdio: "inherit" }).status ?? 1;
  process.exit(bad);
}

// Volumes measured as the app measures them (to a millionth; the plain measure is well off on many-patched
// spline faces, and a hollowed freeform is all such faces).
const volume = (s: Shape3D | undefined) => (s ? measureVolume(s) : 0);

// ------------------------------------------------------------------ the engine

// As the app does: a fresh engine when this one has grown 500 MB past where it
// started (it gives nothing back), and when it breaks down (then the rebuild
// is done again on the fresh one). Each breakdown is recorded.
const memMB = () => ((getOC() as any).wasmMemory?.buffer.byteLength ?? 0) / 2 ** 20;
let freshMB = memMB();
// (As the app: the memory after the first rebuild on a fresh engine is the project's own, not memory lost.)
let measureFresh = true;
const faults: string[] = [];
async function freshEngine() {
  setOC(await (opencascade as unknown as () => Promise<any>)());
  resetKernel();
  freshMB = memMB();
  measureFresh = true;
}
const settled = () => {
  if (measureFresh) freshMB = memMB();
  measureFresh = false;
};
const isFault = (e: unknown) => e instanceof Error && (e.name === "KernelFault" || /broke down|table index|out of bounds|unreachable/.test(e.message));
async function build(fs: Feature[], bodyId?: string): ReturnType<typeof after> {
  if (memMB() > 500 + freshMB) await freshEngine();
  try {
    const a = await after(fs, bodyId);
    settled();
    return a;
  } catch (e) {
    if (!isFault(e)) throw e;
    faults.push(`rebuild: ${(e as any).featureId ?? ""} ${String(e).slice(0, 80)} at ${memMB().toFixed(0)} MB (fresh ${freshMB.toFixed(0)} MB)`);
    await freshEngine();
    return await after(fs, bodyId);
  }
}
async function exported(fs: Feature[], format: "stl" | "step" | "mesh", only?: string[]): Promise<Blob> {
  if (memMB() > 500 + freshMB) await freshEngine();
  try {
    return await exportBodies(fs, format, only);
  } catch (e) {
    if (!isFault(e)) throw e;
    faults.push(`export ${format} ${only ?? ""}: ${String(e).slice(0, 80)} at ${memMB().toFixed(0)} MB (fresh ${freshMB.toFixed(0)} MB)`);
    await freshEngine();
    return await exportBodies(fs, format, only);
  }
}
/** The end of a part: the engine's breakdowns said (and counted as a failure: the engine was well under its limit). */
function finish(): never {
  for (const f of faults) console.log("  engine broke down: " + f);
  check("the engine never broke down below its memory limit", faults.length === 0, `${faults.length} times`);
  done();
}

// ------------------------------------------------------------------ the model

const ff = (id: string, cage: Cage, extra: object = {}): Feature => ({ id, name: id, type: "freeform", cage, ...extra }) as Feature;
const W = 60, L = 110, H = 36;
const isRim = (c: Cage, a: number, b: number) => {
  const [p, q] = [c.verts[a], c.verts[b]];
  return p[2] < 1e-6 && q[2] < 1e-6 && ((near(Math.abs(p[0]), W / 2) && near(Math.abs(q[0]), W / 2)) || (near(Math.abs(p[1]), L / 2) && near(Math.abs(q[1]), L / 2)));
};
/** The mouse's cage: a box cage, its top lowered to the front and narrowed, the front lower; the bottom rim creased. */
function mouseCage(): Cage {
  const c = boxCage([W, L, H], 2);
  const rim = cageEdges(c).filter(([a, b]) => isRim(c, a, b));
  c.verts = c.verts.map(([x, y, z]): Vec3 => {
    let X = x, Z = z;
    if (z > H - 1e-6) { Z = z - (y > 0 ? 4 : -2); X = x * 0.8; }
    if (y > L / 2 - 1e-6) { Z = Z * 0.7; X = X * 0.85; }
    return [X, y, Z];
  });
  return { ...c, creases: rim };
}
/** The point at the top middle (on the symmetry plane). */
function topPoint(c: Cage): number {
  let best = -1;
  c.verts.forEach((v, i) => { if (near(v[0], 0) && near(v[1], 0) && (best < 0 || v[2] > c.verts[best][2])) best = i; });
  return best;
}
const hump = (c: Cage, up: number): Cage => {
  const t = topPoint(c);
  return { ...c, verts: c.verts.map((v, i): Vec3 => (i === t ? [v[0], v[1], v[2] + up] : v)) };
};
/** The left side's back upper face pushed out (a thumb rest). */
function thumb(c: Cage, d: number): Cage {
  const cen = (f: number[]) => [0, 1, 2].map((k) => f.reduce((s, v) => s + c.verts[v][k], 0) / 4);
  const i = c.faces.findIndex((f) => { const m = cen(f); return m[0] < -W / 2 + 4 && m[1] < 0 && m[2] > H / 2; });
  return { ...extrudeFaces(c, [i], d)!.cage, creases: c.creases };
}

const bi = (r: any, id: string) => r.bodies.find((b: any) => b.id === id);
const fref = (id: string, f: any): FaceRef => ({ body: id, center: f.center, normal: f.normal, area: f.area, ...(f.step ? { step: f.step } : {}), ...(f.curve ? { curve: f.curve } : {}) });
function faceOf(r: any, id: string, pred: (f: any) => boolean): FaceRef {
  const f = bi(r, id).faces.find(pred);
  if (!f) throw new Error("test: no such face on " + id);
  return fref(id, f);
}
const edgesOf = (r: any, id: string, pred: (e: any) => boolean): EdgeRef[] =>
  bi(r, id).edges.filter(pred).map((e: any) => ({ body: id, mid: e.mid, dir: e.dir, length: e.length, ...(e.steps ? { steps: e.steps } : {}), ...(e.curves ? { curves: e.curves } : {}) }));

/** What each step left, for the checks of the build part. */
const at: Record<string, { vols: Record<string, number>; errors: string[]; r: any; ms: number }> = {};
async function step(fs: Feature[], label: string) {
  const t = performance.now();
  const a = await build(fs);
  const vols: Record<string, number> = {};
  for (const [id, s] of bodies()) vols[id] = volume(s as Shape3D);
  at[label] = { vols, errors: a.errors, r: a.r, ms: performance.now() - t };
  return a;
}

/** The whole model, its faces and edges picked as a user picks them while building. */
async function makeModel(): Promise<Feature[]> {
  const fs: Feature[] = [];
  const c0 = mouseCage();
  fs.push(ff("M", c0, { symmetry: { origin: [0, 0, 0], normal: [1, 0, 0] } }));
  let a = await step(fs, "M");
  const c1 = hump(c0, 8);
  fs.push({ id: "E1", name: "E1", type: "freeformEdit", target: "M", patch: { cage: c1 } } as Feature);
  a = await step(fs, "E1");
  fs.push({ id: "E2", name: "E2", type: "freeformEdit", target: "M", patch: { cage: thumb(c1, 6) } } as Feature);
  a = await step(fs, "E2");
  // hollowed, open at the flat bottom (its four patches)
  const bottoms = bi(a.r, "M").faces.filter((f: any) => f.normal[2] < -0.999 && near(f.center[2], 0, 1e-3)).map((f: any) => fref("M", f));
  fs.push({ id: "ShM", name: "ShM", type: "shell", body: "M", faces: bottoms, thickness: 1.5 } as Feature);
  a = await step(fs, "ShM");
  // a base plate a little bigger than the body, joined
  const sPl = sketch("sPl", XY(-3), [rect("pl", -32, -58, 32, 58)]);
  fs.push(sPl, extrude("Pl", sPl, 3, "join", { target: "M" }));
  a = await step(fs, "Pl");
  // the battery hole through the plate
  const sBat = sketch("sBat", XY(-3), [rect("bat", -9, -30, 9, 10)]);
  fs.push(sBat, extrude("Bat", sBat, 3, "cut", { target: "M" }));
  a = await step(fs, "Bat");
  // the nose: a cylinder along y, into the freeform front
  const sNose = sketch("sNose", { origin: [0, 50, 0], xDir: [1, 0, 0], normal: [0, 1, 0] }, [circle("nc", 0, -8, 4)]);
  fs.push(sNose, extrude("Nose", sNose, 12, "join", { target: "M" }));
  a = await step(fs, "Nose");
  // rounded where the nose meets the freeform front (its two half circles)
  const noseSeam = edgesOf(a.r, "M", (e) => near(e.mid[1], 55, 0.5) && near(e.length, 12.57, 0.3) && Math.abs(e.mid[0]) > 3);
  fs.push({ id: "Fn", name: "Fn", type: "fillet", edges: noseSeam, radius: 1.5 } as Feature);
  a = await step(fs, "Fn");
  // rounded where the body's outside meets the plate: one edge picked, the smooth rim follows
  const rimEdge = edgesOf(a.r, "M", (e) => near(e.mid[2], 0, 1e-3) && near(e.mid[1], -26.35, 0.3) && e.mid[0] > 29);
  fs.push({ id: "Fp", name: "Fp", type: "fillet", edges: rimEdge, radius: 1 } as Feature);
  a = await step(fs, "Fp");
  // the battery hole's mouth chamfered
  const mouth = edgesOf(a.r, "M", (e) => e.type === "LINE" && near(e.mid[2], -3, 1e-3) && (near(Math.abs(e.mid[0]), 9, 1e-3) || near(e.mid[1], -30, 1e-3) || near(e.mid[1], 10, 1e-3)));
  fs.push({ id: "Ch", name: "Ch", type: "chamfer", edges: mouth, radius: 0.8 } as Feature);
  a = await step(fs, "Ch");
  // the plate's +x side moved out 1, its bottom put on z = -4
  const plSide = faceOf(a.r, "M", (f) => f.type === "PLANE" && f.normal[0] > 0.999 && f.center[2] < 0);
  fs.push({ id: "MvF", name: "MvF", type: "moveFace", face: plSide, translate: [1, 0, 0] } as Feature);
  a = await step(fs, "MvF");
  const plBot = faceOf(a.r, "M", (f) => f.type === "PLANE" && f.normal[2] < -0.999 && near(f.center[2], -3, 1e-3));
  fs.push({ id: "RpF", name: "RpF", type: "replaceFace", face: plBot, plane: XY(-4) } as Feature);
  a = await step(fs, "RpF");
  // the wheel: an exact cylinder along x, ridges wrapped round it
  const sWh = sketch("sWh", YZ(-3), [circle("wc", 25, 44, 7)]);
  fs.push(sWh, extrude("Wh", sWh, 6, "new"));
  a = await step(fs, "Wh");
  const whRound = faceOf(a.r, "Wh", (f) => f.type === "CYLINDRE");
  const ridges: SketchEntity[] = [];
  for (let k = -4; k <= 4; k++) ridges.push(rect(`g${k + 4}`, -2.5, k * 2.4 - 0.5, 2.5, k * 2.4 + 0.5));
  fs.push(sketch("sRid", { origin: [0, 25, 51], xDir: [1, 0, 0], normal: [0, 0, 1] }, ridges), { id: "Wr", name: "Wr", type: "wrap", source: profile("sRid", ridges), face: whRound, height: 0.6 } as Feature);
  a = await step(fs, "Wr");
  // a side button on the right, its outer face made freeform (bulged 1.5), mirrored to the left
  const sSB = sketch("sSB", XY(14), [rect("sb", 28, -22, 32, -8)]);
  fs.push(sSB, extrude("SB", sSB, 6, "new"));
  a = await step(fs, "SB");
  {
    const b = bi(a.r, "SB");
    const i = b.faces.findIndex((f: any) => f.normal[0] > 0.999);
    const f = b.faces[i];
    const g = b.faceGroups.find((x: any) => x.face === i);
    const Pt = (k: number): Vec3 => [b.positions[3 * k], b.positions[3 * k + 1], b.positions[3 * k + 2]];
    const tris: [Vec3, Vec3, Vec3][] = [];
    for (let t = g.start; t < g.start + g.count; t += 3) tris.push([Pt(b.indices[t]), Pt(b.indices[t + 1]), Pt(b.indices[t + 2])]);
    const cage = faceCage(tris, f.center, f.normal, 5)!;
    const border = new Set(boundaryEdges(cage).flat());
    const verts = cage.verts.map((v, k): Vec3 => (border.has(k) ? v : [v[0] + 1.5, v[1], v[2]]));
    fs.push({ id: "FF", name: "FF", type: "faceFreeform", face: fref("SB", f), cage: { faces: cage.faces, verts } } as Feature);
  }
  a = await step(fs, "FF");
  fs.push({ id: "Mir", name: "Mir", type: "transform", bodies: ["SB"], copy: true, op: { kind: "mirror", plane: YZ(0) } } as Feature);
  a = await step(fs, "Mir");
  // grip dots: a little block repeated along the side
  const sDot = sketch("sDot", XY(6), [rect("dt", 29, 0, 31, 2)]);
  fs.push(sDot, extrude("Dot", sDot, 2, "new"));
  fs.push({ id: "Pat", name: "Pat", type: "transform", bodies: ["Dot"], copy: true, op: { kind: "linear", dir: [0, 1, 0], spacing: 6, count: 4 } } as Feature);
  a = await step(fs, "Pat");
  // the button plate: a sheet 1.5 thick, split down the middle
  {
    const c = planeCage([50, 44], 4, [0, 32, 34]);
    c.verts = c.verts.map(([x, y, z]): Vec3 => [x, y, z + 3 * Math.cos(x / 30) - (y - 32) * 0.08]);
    fs.push(ff("Btn", c, { surface: true, thickness: 1.5, thickSide: "down" }));
  }
  a = await step(fs, "Btn");
  fs.push({ id: "Sp", name: "Sp", type: "split", body: "Btn", plane: YZ(0) } as Feature);
  a = await step(fs, "Sp");
  // a palm pad: a bumpy sheet filled down to the ground, then hollowed from below
  {
    const c = planeCage([40, 50], 4, [90, 0, 12]);
    c.verts = c.verts.map(([x, y, z]): Vec3 => (Math.abs(x - 90) < 19 && Math.abs(y) < 24 ? [x, y, z + 5 * Math.cos((x - 90) / 14) * Math.cos(y / 18)] : [x, y, z]));
    fs.push(ff("Pad", c, { surface: true }));
  }
  fs.push({ id: "FtP", name: "FtP", type: "fillToPlane", body: "Pad", plane: XY(0) } as Feature);
  a = await step(fs, "FtP");
  const padBot = faceOf(a.r, "Pad", (f) => f.normal[2] < -0.999 && near(f.center[2], 0, 1e-3));
  fs.push({ id: "ShP", name: "ShP", type: "shell", body: "Pad", faces: [padBot], thickness: 1.2 } as Feature);
  a = await step(fs, "ShP");
  // the cable stub, bridged to the nose's end, its far end scaled down
  const sCB = sketch("sCB", { origin: [0, 80, 0], xDir: [1, 0, 0], normal: [0, 1, 0] }, [rect("cb", -5, -13, 5, -3)]);
  fs.push(sCB, extrude("CB", sCB, 8, "new"));
  a = await step(fs, "CB");
  const noseEnd = faceOf(a.r, "M", (f) => f.type === "PLANE" && f.normal[1] > 0.999 && near(f.center[1], 62, 1e-3));
  const cbBack = faceOf(a.r, "CB", (f) => f.normal[1] < -0.999);
  fs.push({ id: "Cn", name: "Cn", type: "connect", faces: [noseEnd, cbBack], mode: "new" } as Feature);
  a = await step(fs, "Cn");
  const cbEnd = faceOf(a.r, "CB", (f) => f.normal[1] > 0.999);
  fs.push({ id: "ScF", name: "ScF", type: "scaleFace", face: cbEnd, u: [1, 0, 0], factors: [0.7, 0.7] } as Feature);
  a = await step(fs, "ScF");
  // the cable: a closed spline section swept along a spline from the stub's end
  {
    const sec = { id: "cs", kind: "spline", closed: true, mode: "fit", points: [[2.4, -8], [1.2, -6.2], [-1.2, -6.2], [-2.4, -8], [-1.2, -9.8], [1.2, -9.8]] } as SketchEntity;
    const path = { id: "cp", kind: "spline", closed: false, mode: "fit", points: [[0, 88], [6, 110], [-4, 135], [3, 160]] } as SketchEntity;
    fs.push(sketch("sSec", { origin: [0, 88, 0], xDir: [1, 0, 0], normal: [0, 1, 0] }, [sec]), sketch("sPath", XY(8), [path]));
    fs.push({ id: "Cab", name: "Cab", type: "sweep", source: profile("sSec", [sec]), path: { kind: "sketch", sketch: "sPath", entities: ["cp"] }, mode: "new" } as Feature);
  }
  a = await step(fs, "Cab");
  // a strain relief at the back: a loft from a spline ring with a round hole to a round ring
  {
    const outer = { id: "o", kind: "spline", closed: true, mode: "fit", points: [[7, 8], [0, 14], [-7, 8], [-5, 2], [5, 2]] } as SketchEntity;
    const e1 = [outer, circle("h1", 0, 8, 2.5)];
    const e2 = [circle("o2", 0, 8, 4), circle("h2", 0, 8, 2)];
    const ring = (rs: any[]) => rs.filter((r) => Math.abs(Math.abs(r.a) - Math.PI * 6.25) > 1 && Math.abs(Math.abs(r.a) - Math.PI * 4) > 1);
    fs.push(sketch("sL1", XZ(-58), e1), sketch("sL2", XZ(-72), e2));
    fs.push({ id: "Lo", name: "Lo", type: "loft", sections: [profile("sL1", e1, ring), profile("sL2", e2, ring)], ruled: false, mode: "new" } as Feature);
  }
  a = await step(fs, "Lo");
  // the rim fillet taken off again (its faces deleted)
  const rimFaces = bi(a.r, "M").faces.filter((f: any) => f.step === "Fp" && f.area < 60).map((f: any) => fref("M", f));
  fs.push({ id: "Del", name: "Del", type: "deleteGeom", body: "M", faces: rimFaces, edges: [], vertices: [] } as Feature);
  a = await step(fs, "Del");
  // a fill over a saddle-shaped loop of four splines
  {
    const sp = (id: string, pts: [number, number][], z: number[]) => ({ id, kind: "spline", closed: false, mode: "fit", points: pts, z }) as SketchEntity;
    const es = [sp("f1", [[-110, -20], [-90, -20], [-70, -20]], [0, 4, 0]), sp("f2", [[-70, -20], [-70, 0], [-70, 20]], [0, -4, 0]), sp("f3", [[-70, 20], [-90, 20], [-110, 20]], [0, 4, 0]), sp("f4", [[-110, 20], [-110, 0], [-110, -20]], [0, -4, 0])];
    fs.push(sketch("sFl", XY(10), es), { id: "Fl", name: "Fl", type: "fill", boundary: [{ kind: "sketch", sketch: "sFl", entities: ["f1", "f2", "f3", "f4"] }] } as Feature);
  }
  a = await step(fs, "Fl");
  return fs;
}

// ------------------------------------------------------------------ shared checks

/** An error a user can read: no code words, no kernel words. */
const RAW = /undefined|NaN|null|Cannot read|is not a function|\[object|Standard_|StdFail|TopoDS|BRep_|gp_|Geom_|OCC|wasm|table index|out of bounds|unreachable|RuntimeError|TypeError/;
const plain = (e: string) => e.length > 8 && !RAW.test(e);
/** The bodies that are sheets on purpose (a fill): not solids. */
const SHEETS = new Set(["Fl"]);
function unsound(sheets: string[] = []): string[] {
  const out: string[] = [];
  for (const [id, s] of bodies()) {
    if (SHEETS.has(id)) continue;
    // (A body that is a sheet on purpose after the edit: one clean open surface is sound for it.)
    if (sheets.includes(id) && health(s as Shape3D, id).valid && health(s as Shape3D, id).solids === 0) continue;
    const h = health(s as Shape3D, id);
    if (!h.healthy) out.push(`${id}: ${JSON.stringify({ valid: h.valid, solids: h.solids, open: h.openEdges, pinched: h.pinched, thin: h.thin, vol: +h.volume.toFixed(2) })}`);
  }
  return out;
}
const vols = () => Object.fromEntries([...bodies()].map(([id, s]) => [id, volume(s as Shape3D)]));
const half = (s: Shape3D, side: -1 | 1) => volume(s.intersect(makeBox(side < 0 ? [-500, -500, -500] : [0, -500, -500], side < 0 ? [0, 500, 500] : [500, 500, 500]) as any) as Shape3D);
/** The volume of a fine mesh of the body (within 0.002 mm of its faces): a measure that does not integrate the faces. */
function meshVolume(sh: Shape3D, tol = 0.002): number {
  const m = sh.mesh({ tolerance: tol, angularTolerance: 0.05 });
  let v = 0;
  const P = (i: number) => [m.vertices[3 * i], m.vertices[3 * i + 1], m.vertices[3 * i + 2]];
  for (let k = 0; k < m.triangles.length; k += 3) {
    const [A, B, C] = [P(m.triangles[k]), P(m.triangles[k + 1]), P(m.triangles[k + 2])];
    v += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
  }
  return v;
}
const copyOf = (fs: Feature[]) => JSON.parse(JSON.stringify(fs)) as Feature[];
const find = (fs: Feature[], id: string) => fs.find((f) => f.id === id) as any;

// ------------------------------------------------------------------ part: build

if (PART === "build") {
  // A fully creased box cage is the box, exactly; a creased cage of 2 a side too.
  for (const n of [1, 2]) {
    const c = boxCage([20, 30, 10], n);
    const { body, err } = await build([ff("b", { ...c, creases: cageEdges(c) })], "b");
    const h = body && health(body);
    check(`a box cage of ${n} a side, every edge creased: the box itself (6000, 20 x 30 x 10)`, !err && !!h && h.healthy && near(volume(body), 6000, 1e-6) && near(h.box[1][0] - h.box[0][0], 20, 1e-5) && near(h.box[1][2] - h.box[0][2], 10, 1e-5), `${err ?? ""} ${volume(body)}`);
  }
  // A cage refined once (one subdivision level more) is the same smooth shape.
  {
    const c = mouseCage();
    const v0 = volume((await build([ff("M", c)], "M")).body);
    const a = await build([ff("M", refineCage(c))], "M");
    check("the mouse cage refined once: the same body (volume within 0.05%)", !a.err && near(volume(a.body), v0, v0 * 5e-4) && health(a.body!).healthy, `${volume(a.body)} / ${v0} ${a.err ?? ""}`);
  }

  const t0 = performance.now();
  const fs = await makeModel();
  console.log(`(model of ${fs.length} steps built step by step in ${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  const V = (label: string, id = "M") => at[label]?.vols[id] ?? NaN;
  const noErr = (label: string, ok: string[] = []) => at[label].errors.filter((e) => !ok.some((k) => e.startsWith(k + ":")));
  // (30 s for one step on a quiet machine; 45 s, the machine being shared with other work.)
  for (const label of Object.keys(at)) check(`${label}: built in under 45 s`, at[label].ms < 45000, `${(at[label].ms / 1000).toFixed(1)} s`);

  const M0 = bodies; // (for type inference only)
  void M0;
  // The body: symmetric about x = 0, the bottom flat.
  {
    await build(fs.slice(0, 1));
    const m = bodies().get("M") as Shape3D;
    const h = health(m);
    check("body: sound, symmetric box (x from -a to a)", h.healthy && near(h.box[0][0], -h.box[1][0], 1e-6) && near(h.box[0][2], 0, 1e-5), JSON.stringify(h.box));
    check("body: its two halves the same volume", near(half(m, -1), half(m, 1), 1e-5 * h.volume), `${half(m, -1)} ${half(m, 1)}`);
    const bottoms = m.faces.filter((f) => { const b = f.boundingBox.bounds; return Math.abs(b[0][2]) < 1e-5 && Math.abs(b[1][2]) < 1e-5; });
    check("body: the creased rim gives a flat bottom (4 patches lying in z = 0)", bottoms.length === 4, `${bottoms.length}`);
    await build(fs.slice(0, 2));
    const m1 = bodies().get("M") as Shape3D;
    check("hump pulled up on the symmetry plane: bigger, still symmetric halves", V("E1") > V("M") && near(half(m1, -1), half(m1, 1), 1e-5 * V("E1")), `${V("M")} -> ${V("E1")}, halves ${half(m1, -1)} ${half(m1, 1)}`);
    await build(fs.slice(0, 3));
    const m2 = bodies().get("M") as Shape3D;
    check("thumb rest pushed out of the left side: bigger, the left half the bigger one", V("E2") > V("E1") + 1000 && half(m2, -1) > half(m2, 1) + 1000 && health(m2).healthy, `${V("E2")} ${half(m2, -1)} ${half(m2, 1)}`);
    // A shell 1.5 thick, open at the bottom: about its outside area (bottom left out) times 1.5.
    const outside = m2.faces.reduce((s, f) => { const b = f.boundingBox.bounds; return Math.abs(b[1][2]) < 1e-5 ? s : s + measureArea(f); }, 0);
    check("hollowed 1.5 open at the bottom: about the outside's area times 1.5 (0.9 to 1.0 of it, the inside being smaller)", noErr("ShM").length === 0 && V("ShM") > 0.9 * 1.5 * outside && V("ShM") < 1.5 * outside, `${V("ShM").toFixed(1)} area ${outside.toFixed(1)} x 1.5 = ${(outside * 1.5).toFixed(1)}`);
  }
    const tolM = 1e-6 * V("RpF");
  check("base plate joined under the rim: 64 x 116 x 3 more", near(V("Pl") - V("ShM"), 64 * 116 * 3, tolM), `${V("Pl") - V("ShM")}`);
  check("battery hole through the plate: 18 x 40 x 3 less", near(V("Pl") - V("Bat"), 18 * 40 * 3, tolM), `${V("Pl") - V("Bat")}`);
  check("nose joined: more than its part outside (7 long) and less than all of it", V("Nose") - V("Bat") > Math.PI * 16 * 7 && V("Nose") - V("Bat") < Math.PI * 16 * 12, `${V("Nose") - V("Bat")}`);
  check("nose rounded where it meets the freeform: two edges found, a little more", noErr("Fn").length === 0 && V("Fn") > V("Nose") && V("Fn") - V("Nose") < 40, `${V("Fn") - V("Nose")} ${at.Fn.errors}`);
  {
    // A concave fillet of r on an edge adds (1 - pi/4) r^2 per length: the rim is its outside loop at z = 0.
    const rim = edgesOf(at.E2.r, "M", (e) => near(e.mid[2], 0, 1e-3) && near(e.start[2], 0, 1e-3) && near(e.end[2], 0, 1e-3) && Math.abs(e.mid[0]) > 5 && Math.abs(e.mid[1]) > 5);
    const len = rim.reduce((s, e) => s + e.length, 0);
    check("rim rounded where the body meets the plate (one edge picked, the loop followed): (1 - pi/4) x length more", noErr("Fp").length === 0 && near(V("Fp") - V("Fn"), (1 - Math.PI / 4) * len, 0.03 * (1 - Math.PI / 4) * len + tolM), `${(V("Fp") - V("Fn")).toFixed(2)} vs ${((1 - Math.PI / 4) * len).toFixed(2)} (rim ${len.toFixed(1)} long, ${rim.length} edges) ${at.Fp.errors}`);
  }
  // A 0.8 chamfer round an 18 x 40 hole: 0.32 x 116 plus the corners.
  check("hole's mouth chamfered 0.8: 37.8 less", near(V("Fp") - V("Ch"), 0.32 * 116 + (4 / 3) * 0.512, tolM + 0.05), `${V("Fp") - V("Ch")}`);
  check("plate's side moved out 1: 116 x 3 more", near(V("MvF") - V("Ch"), 348, tolM), `${V("MvF") - V("Ch")}`);
  // The plate 1 deeper: a slab of its outline less the hole, the chamfer's slopes running on down (a wider mouth).
  check("plate's bottom put on z = -4: 1 x (65 x 116 - 18 x 40) more, the chamfer's slopes run on down", near(V("RpF") - V("MvF"), 65 * 116 - 720 - (58 * 3.24 + (4 / 3) * 1.8 ** 3) + (58 * 0.64 + (4 / 3) * 0.512), tolM + 0.1), `${V("RpF") - V("MvF")}`);
  check("wheel: pi 7^2 x 6", near(V("Wh", "Wh"), Math.PI * 49 * 6, 1e-6));
  check("ridges wrapped round the wheel, 0.6 proud: 9 x 5 x 1 x 0.6 more, a little more for the curve", near(V("Wr", "Wh") - V("Wh", "Wh"), 27 * (7.3 / 7), 0.6), `${V("Wr", "Wh") - V("Wh", "Wh")}`);
  check("side button 4 x 14 x 6, its face bulged 1.5 freeform: bigger", near(V("SB", "SB"), 336, 1e-6) && V("FF", "SB") > 336 + 10 && V("FF", "SB") < 336 + 1.5 * 84, `${V("FF", "SB")}`);
  check("mirrored to the left: the same volume", near(V("Mir", "Mir:SB:0"), V("Mir", "SB"), 1e-6), JSON.stringify(at.Mir.vols));
  check("grip dots repeated: four, each 8", ["Dot", "Pat:Dot:0", "Pat:Dot:1", "Pat:Dot:2"].every((id) => near(V("Pat", id), 8, 1e-6)), JSON.stringify(at.Pat.vols));
  check("button plate split down its middle: two halves alike, together the plate", near(V("Sp", "Btn"), V("Sp", "Sp"), 1e-4) && near(V("Sp", "Btn") + V("Sp", "Sp"), V("Btn", "Btn"), 1e-3), `${V("Sp", "Btn")} ${V("Sp", "Sp")} ${V("Btn", "Btn")}`);
  check("palm pad filled to the ground: between 40 x 50 x 7 and 40 x 50 x 17", V("FtP", "Pad") > 40 * 50 * 7 && V("FtP", "Pad") < 40 * 50 * 17, `${V("FtP", "Pad")}`);
  check("palm pad hollowed 1.2 from below: much less, more than nothing", noErr("ShP").length === 0 && V("ShP", "Pad") < V("FtP", "Pad") / 3 && V("ShP", "Pad") > 1000, `${V("ShP", "Pad")}`);
  check("bridge from the nose to the stub: a body of its own", noErr("Cn").length === 0 && V("Cn", "Cn") > 18 * 50 * 0.5, `${V("Cn", "Cn")}`);
  check("stub's end scaled 0.7: a frustum, 8/3 (100 + 49 + 70)", near(V("ScF", "CB"), (8 / 3) * (100 + 49 + 70), 1e-6), `${V("ScF", "CB")}`);
  check("cable swept: sound", noErr("Cab").length === 0 && V("Cab", "Cab") > 500, `${V("Cab", "Cab")}`);
  check("strain relief lofted ring to ring: between the two rings' areas times 14", noErr("Lo").length === 0 && V("Lo", "Lo") > 37.6 * 14 && V("Lo", "Lo") < 123.1 * 14, `${V("Lo", "Lo")}`);
  check("rim fillet's faces deleted: the body as before the fillet", noErr("Del").length === 0 && near(V("Del"), V("RpF") - (V("Fp") - V("Fn")), tolM + 0.5), `${V("Del")} vs ${V("RpF") - (V("Fp") - V("Fn"))} ${at.Del.errors}`);
  {
    await build(fs);
    const s = bodies().get("Fl") as Shape3D | undefined;
    const h = s && health(s, "Fl");
    check("fill over the saddle: one sheet, open all round, bigger than its 40 x 40 shadow", !!h && h.solids === 0 && h.shells === 1 && s!.faces.length === 1 && measureArea(s!) > 1600, `${JSON.stringify(h)}`);
  }
  // The whole model at the end.
  const last = await build(fs);
  check("the finished model: at most the rim fillet's delete refused (it is checked above)", last.errors.every((e) => e.startsWith("Del:")), last.errors);
  check("the finished model: every body sound", unsound().length === 0, unsound());
  check("every message plain", last.errors.every(plain), last.errors);
  // The same rebuilt from nothing.
  const warm = vols();
  resetKernel();
  await build(copyOf(fs));
  const cold = vols();
  check("rebuilt from nothing: the same bodies, the same volumes", Object.keys(warm).length === Object.keys(cold).length && Object.keys(warm).every((k) => near(warm[k], cold[k], 1e-6 * Math.max(1, warm[k]))), { warm, cold });
  // The nose fillet's faces deleted (between a cylinder and a freeform): works, or says why.
  {
    const r = (await build(fs)).r;
    const nf = bi(r, "M").faces.filter((f: any) => f.step === "Fn" && f.area < 40).map((f: any) => fref("M", f));
    const pre = fs.slice(0, fs.findIndex((f) => f.id === "Fn") + 1);
    const a = await build([...pre, { id: "Del2", name: "Del2", type: "deleteGeom", body: "M", faces: nf, edges: [], vertices: [] } as Feature], "M");
    check("nose fillet's faces deleted (cylinder meets freeform): the body as before the fillet, or a plain refusal", (!a.err && near(volume(a.body), V("Nose"), 0.5)) || (!!a.err && plain(a.err)), `${a.err ?? volume(a.body)} vs ${V("Nose")}`);
  }
  finish();
}

// ------------------------------------------------------------------ part: rim

// The creased bottom rim of the body (before it is hollowed) rounded: each in a
// process of its own, given 90 s (a fillet of 1 here once never came back).
if (PART === "rimone") {
  const [radius, hollow, plainBox] = [Number(process.argv[3]), process.argv[4] === "hollow", process.argv[5] === "box"];
  // (`box`: the box cage as it comes, only its bottom rim creased.)
  const box = (() => { const c = boxCage([W, L, H], 2); return { ...c, creases: cageEdges(c).filter(([a, b]) => isRim(c, a, b)) }; })();
  const fs: Feature[] = [ff("M", plainBox ? box : mouseCage())];
  let a = await build(fs, "M");
  if (hollow) {
    const bottoms = bi(a.r, "M").faces.filter((f: any) => f.normal[2] < -0.999 && near(f.center[2], 0, 1e-3)).map((f: any) => fref("M", f));
    fs.push({ id: "ShM", name: "ShM", type: "shell", body: "M", faces: bottoms, thickness: 1.5 } as Feature);
    a = await build(fs, "M");
  }
  const V0 = volume(a.body);
  const e = edgesOf(a.r, "M", (x) => near(x.mid[2], 0, 1e-3) && x.mid[0] < -29 && near(x.mid[1], -26.35, 0.5));
  const b = await build([...fs, { id: "F", name: "F", type: "fillet", edges: e, radius } as Feature], "M");
  console.log("RESULT " + JSON.stringify({ edges: e.length, err: b.err ?? null, change: b.err ? null : volume(b.body) - V0, sound: !!b.body && health(b.body).healthy }));
  process.exit(0);
}
if (PART === "rim") {
  const { spawnSync } = await import("node:child_process");
  const one = (radius: number, hollow: boolean, box = false) => {
    const t = performance.now();
    const r = spawnSync(process.execPath, [...process.execArgv, process.argv[1], "rimone", String(radius), hollow ? "hollow" : "solid", box ? "box" : "mouse"], { encoding: "utf8", timeout: 90000 });
    const line = (r.stdout ?? "").split(/\r?\n/).find((l) => l.startsWith("RESULT "));
    return { s: +((performance.now() - t) / 1000).toFixed(1), timedOut: !line, ...(line ? JSON.parse(line.slice(7)) : {}) };
  };
  for (const radius of [1, 0.3]) {
    const r = one(radius, false);
    // (A convex fillet of r takes off (1 - pi/4) r^2 per length, the rim some 290 long.)
    check(`the solid body's creased bottom rim rounded ${radius}: done in under 90 s, sound, a little smaller`, !r.timedOut && r.edges === 1 && !r.err && r.sound && r.change < 0 && r.change > -2 * (1 - Math.PI / 4) * radius * radius * 300, r);
  }
  // The plain box cage (not shaped into the mouse), its bottom rim creased: the same fillets.
  for (const radius of [1, 0.3]) {
    const r = one(radius, false, true);
    check(`a plain creased box cage (60 x 110 x 36) bottom rim rounded ${radius}: done in under 90 s, sound, a little smaller`, !r.timedOut && r.edges === 1 && !r.err && r.sound && r.change < 0 && r.change > -2 * (1 - Math.PI / 4) * radius * radius * 340, r);
  }
  // The hollowed body (open at the bottom, no plate yet): its outer rim, a wall 1.5 thick.
  for (const radius of [1, 0.3]) {
    const h = one(radius, true);
    check(`the hollow body's outer bottom rim (a wall 1.5 thick) rounded ${radius}: done in under 90 s, sound, a little smaller`, !h.timedOut && h.edges === 1 && !h.err && h.sound && h.change < 0, h);
  }
  done();
}

// ------------------------------------------------------------------ part: io

if (PART === "io") {
  const fs = await makeModel();
  await build(fs);
  const V = vols();
  const bodies0 = new Map([...bodies()].map(([id, b]) => [id, b as Shape3D]));
  // (Worked out now: a fresh engine later can't mesh these shapes of the old one.)
  const fine: Record<string, number> = {}, mid: Record<string, number> = {};
  for (const [id, b] of bodies0) if (!SHEETS.has(id)) [fine[id], mid[id]] = [meshVolume(b), meshVolume(b, 0.01)];
  const coarse = bodies0.get("M")!.mesh({ tolerance: 0.05, angularTolerance: 0.2 });
  let Vc = 0;
  {
    // (The volume of that very mesh.)
    const P = (i: number) => [coarse.vertices[3 * i], coarse.vertices[3 * i + 1], coarse.vertices[3 * i + 2]];
    for (let k = 0; k < coarse.triangles.length; k += 3) {
      const [A, B, C] = [P(coarse.triangles[k]), P(coarse.triangles[k + 1]), P(coarse.triangles[k + 2])];
      Vc += (A[0] * (B[1] * C[2] - B[2] * C[1]) - A[1] * (B[0] * C[2] - B[2] * C[0]) + A[2] * (B[0] * C[1] - B[1] * C[0])) / 6;
    }
  }
  {
    // The hollowed mouse measured, against a fine mesh of it (a mesh this fine is good to some 0.05% here:
    // 0.05 -> 0.01 -> 0.002 mm it goes 20472, 20567, 20594 for the body just hollowed).
    const mv = fine.M;
    check("the hollowed mouse's measured volume agrees with a fine mesh of it (within 0.2%)", near(V.M, mv, 2e-3 * mv), `measured ${V.M.toFixed(2)}, mesh ${mv.toFixed(2)} (${((100 * (V.M - mv)) / mv).toFixed(2)}%)`);
    for (const id of ["Wh", "SB", "Pad", "Cab", "Lo"]) {
      const m = fine[id];
      check(`${id}: measured volume agrees with a fine mesh (within 0.2%)`, near(V[id], m, 2e-3 * m), `${V[id]} / ${m}`);
    }
  }
  const b64 = (u: Uint8Array) => Buffer.from(u).toString("base64");
  const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
  const imp = (format: string, data: Uint8Array, extra: object = {}): Feature => ({ id: "I", name: "I", type: "import", format, fileName: "part." + format, data: b64(data), apart: true, ...extra }) as Feature;
  const { objToStl } = await import("../src/io/insert");
  // (A mesh follows the faces to within 0.01 mm: its volume within 0.01 x the body's area of the body's.)
  const A: Record<string, number> = {};
  for (const [id, b] of bodies()) A[id] = measureArea(b as Shape3D);
  const meshNear = (got: number, want: number, id = "M") => Math.abs(got - want) <= 0.01 * A[id] + 1e-3;
  const closedMesh = (b: Shape3D) => ((h) => h.valid && h.solids === 1 && h.openEdges === 0 && h.pinched === 0)(health(b));
  const hinfo = (b: Shape3D | undefined) => (b ? (({ valid, solids, openEdges, pinched, thin }) => ({ valid, solids, openEdges, pinched, thin }))(health(b)) : null);
  for (const id of ["M", "Wh", "SB", "Pad", "Cn", "Cab", "Lo"]) {
    let step: Uint8Array | undefined;
    try {
      step = await bytesOf(await exported(fs, "step", [id]));
    } catch (e) {
      check(`${id}: written as STEP`, false, String(e).slice(0, 200));
    }
    if (step) {
      const a = await build([imp("step", step)], "I");
      // (Compared by fine meshes as well as measured: see the hollow body's check below.)
      const [mb, mo] = a.body ? [meshVolume(a.body, 0.01), mid[id]] : [NaN, NaN];
      check(`${id}: STEP read back in, the same solid (its fine mesh the same)`, !a.err && !!a.body && health(a.body).healthy && near(mb, mo, 2e-4 * mo), `${a.err ?? ""} mesh ${mb} / ${mo}`);
      if (!a.err && a.body) check(`${id}: STEP read back in, measured the same`, near(volume(a.body), V[id], 1e-5 * V[id]), `${volume(a.body)} / ${V[id]}`);
    }
    // (The mouse's own STL is over the import limit: checked by itself below.)
    if (id === "M") continue;
    const stl = await bytesOf(await exported(fs, "stl", [id]));
    const b = await build([imp("stl", stl)], "I");
    // (Sliver triangles of the mesh are counted as hair-thin faces: not asked of a mesh.)
    check(`${id}: STL read back in, closed, its volume`, !b.err && !!b.body && closedMesh(b.body) && meshNear(volume(b.body), fine[id], id), `${b.err ?? volume(b.body)} / ${V[id]} ${JSON.stringify(hinfo(b.body))}`);
  }
  const meshes = JSON.parse(await (await exported(fs, "mesh", ["M"])).text()) as { positions: number[]; indices: number[] }[];
  check("the mouse's print mesh (what its STL holds) can be brought back in: under the 250,000 triangles an import takes", meshes[0].indices.length / 3 <= 250000, `${meshes[0].indices.length / 3} triangles`);
  // (OBJ and glTF from a coarser mesh of it, 0.05 mm, so that they can come in.)
  const m = { positions: Array.from(coarse.vertices), indices: Array.from(coarse.triangles) };
  const mesh = { name: "Mouse", positions: new Float32Array(m.positions), indices: new Uint32Array(m.indices) };
  {
    const file = await bytesOf(await exportThreeMF([mesh], "mouse", await exported(fs, "step", ["M"])));
    const inside = await read3mf(file);
    const a = await build([imp(inside.format, inside.bytes)], "I");
    check("3MF opened again: the exact body inside, the same (by its fine mesh)", inside.format === "step" && !a.err && !!a.body && near(meshVolume(a.body, 0.01), mid.M, 2e-4 * V.M), `${inside.format} ${a.err ?? ""}`);
  }
  {
    let obj = "";
    for (let i = 0; i < m.positions.length; i += 3) obj += `v ${m.positions[i]} ${m.positions[i + 1]} ${m.positions[i + 2]}\n`;
    for (let i = 0; i < m.indices.length; i += 3) obj += `f ${m.indices[i] + 1} ${m.indices[i + 1] + 1} ${m.indices[i + 2] + 1}\n`;
    const a = await build([imp("stl", objToStl(obj))], "I");
    check("OBJ of the mouse read in: closed, its volume", !a.err && !!a.body && closedMesh(a.body) && near(volume(a.body), Vc, 1e-4 * Vc), `${a.err ?? volume(a.body)} / ${Vc}`);
  }
  {
    const g = glb([mesh], "mouse");
    const tris = gltfTriangles(g);
    const a = await build([imp("stl", stlOfTriangles(tris))], "I");
    const h = a.body && health(a.body);
    check("GLB of the mouse read in: closed, its volume, where it was (millimetres, Z up)", !a.err && !!h && closedMesh(a.body!) && near(volume(a.body), Vc, 1e-4 * Vc) && near(h.box[0][2], -4, 0.01), `${a.err ?? volume(a.body)} / ${Vc} ${JSON.stringify(h?.box)}`);
    const r = await build([imp("stl", stlOfTriangles(tris)), { id: "Rp", name: "Rp", type: "repair", bodies: ["I"] } as Feature], "I");
    // (Sound: closed, valid, one solid - a mesh's tiny triangles are kept, and said so.)
    const rh = r.body && health(r.body);
    check("...and repaired: kept as it is (closed, valid, one solid), the same volume", !r.err && !!rh && rh.valid && rh.solids === 1 && rh.openEdges === 0 && near(volume(r.body), Vc, 1e-4 * Vc), `${r.err ?? volume(r.body)} ${JSON.stringify(rh && { valid: rh.valid, solids: rh.solids, open: rh.openEdges })}`);
  }
  {
    // The STL with a hole in it (triangles left out): repair closes it or says so.
    const stl = await bytesOf(await exported(fs, "stl", ["SB"]));
    const n = new DataView(stl.buffer, stl.byteOffset).getUint32(80, true);
    const cut = new Uint8Array(84 + (n - 3) * 50);
    cut.set(stl.subarray(0, 84 + (n - 3) * 50));
    new DataView(cut.buffer).setUint32(80, n - 3, true);
    const r = await build([imp("stl", cut), { id: "Rp", name: "Rp", type: "repair", bodies: ["I"] } as Feature], "I");
    check("a side button's STL with three triangles missing, repaired: a sound body near its volume, or a plain message", (!r.err && !!r.body && health(r.body).healthy && Math.abs(volume(r.body) - V.SB) < 0.05 * V.SB) || (!!r.err && plain(r.err)), `${r.err ?? volume(r.body)} / ${V.SB}`);
  }
  {
    // The wheel's mesh in with its rounds found: the drum one round face again, near its volume.
    const stl = await bytesOf(await exported(fs, "stl", ["Wh"]));
    const a = await build([imp("stl", stl, { round: true })], "I");
    const rounds = a.r.bodies[0]?.faces.filter((f: any) => f.round) ?? [];
    check("the wheel's STL in, rounds made round: sound, its volume, a round face of radius 7 found", !a.err && !!a.body && health(a.body).healthy && Math.abs(volume(a.body) - V.Wh) < 0.01 * V.Wh && rounds.some((f: any) => near(f.round.r, 7, 0.05)), `${a.err ?? volume(a.body)} / ${V.Wh}, rounds ${rounds.map((f: any) => f.round.r)}`);
    // The plain wheel (no ridges): nothing in the way of the round.
    const plainWheel = fs.slice(0, fs.findIndex((f) => f.id === "Wh") + 1);
    const pst = await bytesOf(await exported(plainWheel, "stl", ["Wh"]));
    const p = await build([imp("stl", pst, { round: true })], "I");
    const pr = p.r.bodies[0]?.faces.filter((f: any) => f.round) ?? [];
    check("the plain wheel's STL in with rounds: exactly the cylinder again (pi 7^2 x 6, 3 faces)", !p.err && !!p.body && near(volume(p.body), Math.PI * 49 * 6, 0.01) && p.body.faces.length === 3 && pr.length === 1, `${p.err ?? volume(p.body)} ${p.body?.faces.length} faces`);
    // Its STL rounded, then a fillet on the rounded edge: works like on the drawn one.
    if (!p.err && p.body) {
      const e = edgesOf(p.r, "I", (x) => x.type === "CIRCLE").slice(0, 1);
      const f = await build([imp("stl", pst, { round: true }), { id: "F", name: "F", type: "fillet", edges: e, radius: 1 } as Feature], "I");
      check("...its round edge then filleted 1: sound, smaller", e.length === 1 && !f.err && !!f.body && health(f.body).healthy && volume(f.body) < volume(p.body), `${f.err ?? volume(f.body)}`);
    }
  }
  finish();
}

// ------------------------------------------------------------------ part: edits

// Each edited model is built from nothing in a process of its own, given 120 s: an edit that never comes
// back is then a failure of its own, not the end of the run (a rim fillet once never did).
if (PART === "one") {
  const { readFileSync } = await import("node:fs");
  const fs = JSON.parse(readFileSync(process.argv[3], "utf8")) as Feature[];
  const sheets = (process.argv[4] ?? "").split(",").filter(Boolean);
  const t = performance.now();
  let crash = "";
  let errs: string[] = [];
  let notes: string[] = [];
  try {
    const r = await build(fs);
    errs = r.errors;
    notes = ((r.r as any).notes ?? []).map((n: { featureId: string; message: string }) => `${n.featureId}: ${n.message}`);
  } catch (e) {
    crash = String(e).slice(0, 200);
  }
  const ms = performance.now() - t;
  // (A body left joined along an edge, when a step said so in words: the user was told; not counted.)
  const warned = notes.some((n) => /along an edge|joined along a line/.test(n));
  const bad = crash ? [] : unsound(sheets).filter((x) => !(warned && /"solids":1,"open":0,"pinched":[1-9]/.test(x) && /"thin":0/.test(x)));
  console.log("RESULT " + JSON.stringify({ errs, notes, vols: crash ? {} : vols(), bad, ms, crash, faults }));
  process.exit(0);
}

/** The model's own refusals as built (the rim fillet's delete): left out of what an edit is said to add. */
let knownErrs = new Set<string>();
type Built = { errs: string[]; vols: Record<string, number>; bad: string[]; ms: number; crash: string; faults: string[]; hung?: boolean };
async function buildApart(fs: Feature[], sheets: string[] = []): Promise<Built> {
  const { writeFileSync, mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const dir = mkdtempSync(join(tmpdir(), "simorganic-"));
  const file = join(dir, "model.json");
  writeFileSync(file, JSON.stringify(fs));
  const t = performance.now();
  const r = spawnSync(process.execPath, [...process.execArgv, process.argv[1], "one", file, sheets.join(",")], { encoding: "utf8", timeout: 120000, maxBuffer: 1 << 26 });
  rmSync(dir, { recursive: true, force: true });
  const line = (r.stdout ?? "").split(/\r?\n/).find((l) => l.startsWith("RESULT "));
  if (!line) return { errs: [], vols: {}, bad: [], ms: performance.now() - t, crash: r.error ? "no answer in 120 s" : `the process ended: ${(r.stderr ?? "").split(/\r?\n/).filter(Boolean).slice(-2).join(" / ").slice(0, 200)}`, faults: [], hung: !!r.error };
  return JSON.parse(line.slice(7));
}
/** Rebuilt with `change` made to a copy: no crash, sound bodies, plain messages; the result. */
async function edited(base: Feature[], label: string, change: (fs: Feature[]) => Feature[] | void, opt: { sheets?: string[] } = {}) {
  const fs = copyOf(base);
  const out = change(fs) ?? fs;
  const b = await buildApart(out, opt.sheets);
  // (A sheet left a sheet because the step that makes it a solid was refused, in words: as it should be.)
  const madeSolidBy: Record<string, string[]> = { Pad: ["FtP"], Btn: ["Btn"], Sp: ["Btn"] };
  b.bad = b.bad.filter((x) => {
    const id = x.slice(0, x.indexOf(":"));
    return !(/"solids":0/.test(x) && /"valid":true/.test(x) && (madeSolidBy[id] ?? []).some((st) => b.errs.some((e) => e.startsWith(st + ":"))));
  });
  const raw = b.errs.filter((e) => !plain(e.slice(e.indexOf(":") + 1).trim()));
  // (A rebuild of the whole model from nothing, 44 steps: 60 s, the machine being shared with other work.)
  check(`${label}: no crash, every body sound, messages plain, under 60 s`, !b.crash && !b.bad.length && !raw.length && !b.faults.length && b.ms < 60000, { crash: b.crash, bad: b.bad, raw, faults: b.faults, s: +(b.ms / 1000).toFixed(1), refused: b.errs.filter((e) => !knownErrs.has(e)).map((e) => e.slice(0, 90)) });
  return { errs: b.errs.filter((e) => !knownErrs.has(e)), vols: b.vols, ms: b.ms };
}

if (PART === "edits") {
  const base = await makeModel();
  // MODELDUMP=1 writes the model's feature list to tests/_model.json (for a repro) and stops
  if (process.env.MODELDUMP) { (await import("node:fs")).writeFileSync("tests/_model.json", JSON.stringify(base)); process.exit(0); }
  const b0 = await buildApart(base);
  knownErrs = new Set(b0.errs);
  const V0 = b0.vols;
  const same = (got: Record<string, number>) => Object.keys(V0).length === Object.keys(got).length && Object.keys(V0).every((k) => near(V0[k], got[k], 1e-6 * Math.max(1, V0[k])));
  const back = async (label: string) => {
    const a = await buildApart(copyOf(base));
    check(`${label}, then back: the model exactly as it was`, a.errs.every((e) => knownErrs.has(e)) && same(a.vols), a.errs);
  };
  const E2 = (fs: Feature[]) => find(fs, "E2").patch.cage as Cage;
  const tp = topPoint(find(base, "E2").patch.cage);

  // The cage: the top point higher, lower, through the bottom; all points in a plane; refined.
  for (const up of [6, -20, -60]) {
    const r = await edited(base, `top point moved ${up}`, (fs) => void (E2(fs).verts[tp][2] += up));
    if (up === 6) check("  the body bigger, the rest as it was", r.vols.M > V0.M && r.vols.Wh === V0.Wh && r.errs.length === 0, r.errs);
  }
  await back("top point moved");
  await edited(base, "every cage point put in one plane (z = 10)", (fs) => void (E2(fs).verts = E2(fs).verts.map((v): Vec3 => [v[0], v[1], 10])));
  await edited(base, "the cage folded through itself (top points below the bottom)", (fs) => void (E2(fs).verts = E2(fs).verts.map((v): Vec3 => (v[2] > H / 2 ? [v[0], v[1], -v[2]] : v))));
  await edited(base, "the cage scaled to 0.01", (fs) => void (E2(fs).verts = E2(fs).verts.map((v): Vec3 => [v[0] * 0.01, v[1] * 0.01, v[2] * 0.01])));
  await edited(base, "the cage scaled 20 times", (fs) => void (E2(fs).verts = E2(fs).verts.map((v): Vec3 => [v[0] * 20, v[1] * 20, v[2] * 20])));
  {
    const r = await edited(base, "the cage's creases taken off (the bottom no longer flat)", (fs) => void delete (E2(fs) as any).creases);
    check("  the shell's bottom faces are gone: said in words", r.errs.some((e) => e.startsWith("ShM:")) || r.errs.length === 0, r.errs);
  }
  await edited(base, "the cage refined once (a level finer)", (fs) => void (find(fs, "E2").patch.cage = refineCage(E2(fs))));
  await edited(base, "a cage point made NaN", (fs) => void (E2(fs).verts[tp] = [NaN, 0, 40]));
  // The shell's thickness.
  for (const t of [1, 3, 0, 0.01, -1.5, 50]) await edited(base, `body's shell ${t} thick`, (fs) => void (find(fs, "ShM").thickness = t));
  await back("shell thickness");
  // The plate and the hole.
  for (const d of [6, 0, -3, 0.01]) await edited(base, `plate ${d} thick`, (fs) => void (find(fs, "Pl").distance = d));
  await edited(base, "battery hole moved out past the body's side", (fs) => void (find(fs, "sBat").entities = [rect("bat", 20, -30, 50, 10)]));
  await edited(base, "battery hole made bigger than the plate", (fs) => void (find(fs, "sBat").entities = [rect("bat", -40, -70, 40, 70)]));
  await back("plate and hole");
  // The nose and its fillet.
  for (const r of [6, 0.01, 30]) await edited(base, `nose radius ${r}`, (fs) => void (find(fs, "sNose").entities[0].radius = r));
  for (const r of [0.01, 4, 20]) await edited(base, `nose fillet ${r}`, (fs) => void (find(fs, "Fn").radius = r));
  for (const r of [0.2, 3, 0]) await edited(base, `rim fillet ${r}`, (fs) => void (find(fs, "Fp").radius = r));
  await back("nose and fillets");
  // The sheets.
  for (const t of [0, 0.01, 20, -2]) await edited(base, `button plate ${t} thick`, (fs) => void (find(fs, "Btn").thickness = t), { sheets: t <= 0 ? ["Btn", "Sp"] : [] });
  await edited(base, "button plate flat (its points all in a plane)", (fs) => void (find(fs, "Btn").cage.verts = find(fs, "Btn").cage.verts.map((v: Vec3) => [v[0], v[1], 34])));
  await edited(base, "palm pad's sheet pushed below the ground it is filled to", (fs) => void (find(fs, "Pad").cage.verts = find(fs, "Pad").cage.verts.map((v: Vec3) => [v[0], v[1], v[2] - 30])));
  await edited(base, "palm pad's sheet folded over itself", (fs) => void (find(fs, "Pad").cage.verts = find(fs, "Pad").cage.verts.map((v: Vec3) => (v[0] > 90 ? [180 - v[0] + 5, v[1], v[2] + 3] : v))));
  await back("sheets");
  // The exact insert (the side button) bigger and moved: the freeform face, the mirror follow.
  {
    const r = await edited(base, "side button 8 wide and moved up 4", (fs) => {
      find(fs, "sSB").entities = [rect("sb", 28, -24, 32, -6)];
      find(fs, "sSB").plane = XY(18);
    });
    check("  its mirrored copy still the same volume", near(r.vols.SB, r.vols["Mir:SB:0"], 1e-6) && r.vols.SB > V0.SB, `${r.vols.SB} ${r.vols["Mir:SB:0"]} ${r.errs}`);
  }
  await edited(base, "wheel radius 3 (the ridges wrapped round a smaller drum)", (fs) => void (find(fs, "sWh").entities[0].radius = 3));
  await edited(base, "stub's end scaled to 0", (fs) => void (find(fs, "ScF").factors = [0, 0]));
  await edited(base, "stub's end scaled 3 times", (fs) => void (find(fs, "ScF").factors = [3, 3]));
  await edited(base, "bridge bowed out 3 and its outline half the faces'", (fs) => void Object.assign(find(fs, "Cn"), { bulge: 3, size: 0.5 }));
  await edited(base, "loft's hole as big as its outline", (fs) => void (find(fs, "sL1").entities[1].radius = 9));
  await edited(base, "sweep's path a single point", (fs) => void (find(fs, "sPath").entities[0].points = [[0, 88], [0, 88]]));
  await edited(base, "wrap 5 deep into the wheel", (fs) => void (find(fs, "Wr").height = -5));
  await back("inserts and ends");
  // Combinations.
  await edited(base, "together: hump up 6, shell 1, plate 5, nose 5, rim fillet 0.5", (fs) => {
    E2(fs).verts[tp][2] += 6;
    find(fs, "ShM").thickness = 1;
    find(fs, "Pl").distance = 5;
    find(fs, "sNose").entities[0].radius = 5;
    find(fs, "Fp").radius = 0.5;
  });
  await edited(base, "together: cage refined and the top point down 10, button plate 3 thick", (fs) => {
    E2(fs).verts[tp][2] -= 10;
    find(fs, "E2").patch.cage = refineCage(E2(fs));
    find(fs, "Btn").thickness = 3;
  });
  await back("combinations");
  // Middle steps deleted.
  for (const id of ["E1", "E2", "ShM", "Pl", "Bat", "Nose", "Fn", "Fp", "SB", "FF", "Btn", "FtP", "CB", "Cn", "Wh", "sPath"]) {
    await edited(base, `step ${id} deleted`, (fs) => fs.filter((f) => f.id !== id), { sheets: id === "FtP" ? ["Pad"] : [] });
  }
  await edited(base, "both cage edits deleted", (fs) => fs.filter((f) => f.id !== "E1" && f.id !== "E2"));
  {
    const r = await edited(base, "step M (the freeform itself) deleted", (fs) => fs.filter((f) => f.id !== "M"));
    check("  its edits and what is built on it say so", r.errs.some((e) => e.startsWith("E2:") || e.startsWith("ShM:")), r.errs);
  }
  await back("deletions");
  finish();
}

// ------------------------------------------------------------------ part: fuzz

if (PART === "fuzz") {
  const N = Number(process.argv[3] ?? 50);
  let seed = Number(process.argv[4] ?? 7);
  const R = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const pick = <T,>(a: T[]): T => a[Math.floor(R() * a.length)];
  const base = await makeModel();
  const b0 = await buildApart(base);
  const base0Errs = b0.errs.length;
  const V0 = b0.vols;
  const changes: [string, (fs: Feature[]) => void][] = [
    ["a cage point moved", (fs) => { const c = find(fs, "E2").patch.cage as Cage; const i = Math.floor(R() * c.verts.length); c.verts[i] = c.verts[i].map((x) => x + (R() - 0.5) * 30) as Vec3; }],
    ["a cage point moved far", (fs) => { const c = find(fs, "E2").patch.cage as Cage; const i = Math.floor(R() * c.verts.length); c.verts[i] = c.verts[i].map((x) => x + (R() - 0.5) * 200) as Vec3; }],
    ["two cage points put on one place", (fs) => { const c = find(fs, "E2").patch.cage as Cage; const i = Math.floor(R() * c.verts.length); const j = Math.floor(R() * c.verts.length); c.verts[i] = [...c.verts[j]] as Vec3; }],
    ["shell thickness", (fs) => void (find(fs, "ShM").thickness = pick([0.3, 0.8, 1, 2, 4, 8, 0.05]))],
    ["plate thickness", (fs) => void (find(fs, "Pl").distance = pick([0.5, 1, 5, 10, 0.02]))],
    ["nose radius", (fs) => void (find(fs, "sNose").entities[0].radius = pick([1, 2, 6, 9, 14]))],
    ["nose fillet", (fs) => void (find(fs, "Fn").radius = pick([0.2, 0.8, 2.5, 5]))],
    ["rim fillet", (fs) => void (find(fs, "Fp").radius = pick([0.2, 0.5, 1.5, 2.5]))],
    ["chamfer", (fs) => void (find(fs, "Ch").radius = pick([0.1, 1.4, 2.9, 5]))],
    ["button plate thickness", (fs) => void (find(fs, "Btn").thickness = pick([0.2, 1, 3, 6]))],
    ["a button plate point moved", (fs) => { const v = find(fs, "Btn").cage.verts; const i = Math.floor(R() * v.length); v[i][2] += (R() - 0.5) * 30; }],
    ["a pad point moved", (fs) => { const v = find(fs, "Pad").cage.verts; const i = Math.floor(R() * v.length); v[i][2] += (R() - 0.5) * 40; }],
    ["pad shell thickness", (fs) => void (find(fs, "ShP").thickness = pick([0.4, 2, 5, 12]))],
    ["side button face bulge", (fs) => { const c = find(fs, "FF").cage; const b = new Set(boundaryEdges(c).flat()); const d = (R() - 0.5) * 12; c.verts = c.verts.map((v: Vec3, k: number) => (b.has(k) ? v : [v[0] + d, v[1], v[2]])); }],
    ["bridge bulge", (fs) => void (find(fs, "Cn").bulge = pick([0, 0.5, 2, 4]))],
    ["wrap height", (fs) => void (find(fs, "Wr").height = pick([-1, 0.2, 2, 4]))],
    ["stub scale", (fs) => void (find(fs, "ScF").factors = [pick([0.2, 0.5, 1.5]), pick([0.2, 0.5, 1.5])])],
    ["a cage face pulled out again", (fs) => { const e = find(fs, "E2"); const c = e.patch.cage as Cage; const out = extrudeFaces(c, [Math.floor(R() * c.faces.length)], (R() - 0.3) * 15); if (out) e.patch.cage = { ...out.cage, creases: c.creases }; }],
    ["a step deleted", (fs) => { const i = 1 + Math.floor(R() * (fs.length - 1)); fs.splice(i, 1); }],
  ];
  const record: string[] = [];
  for (let k = 0; k < N; k++) {
    const fs = copyOf(base);
    const did: string[] = [];
    for (let j = 0, n = 1 + Math.floor(R() * 3); j < n; j++) {
      const [name, fn] = pick(changes);
      did.push(name);
      fn(fs);
    }
    // FUZZDUMP=k writes edit k's feature list to tests/_fuzz<k>.json (for a repro) and stops
    if (process.env.FUZZDUMP === String(k)) { (await import("node:fs")).writeFileSync(`tests/_fuzz${k}.json`, JSON.stringify(fs)); console.log(`wrote tests/_fuzz${k}.json: ${did.join(" + ")}`); process.exit(0); }
    if (process.env.FUZZDUMP) continue;
    const b = await buildApart(fs, ["Btn", "Sp", "Pad"].filter(() => did.includes("a step deleted")));
    const [crash, errs, bad, ms] = [b.crash, b.errs, b.bad, b.ms];
    const raw = errs.filter((e) => !plain(e.slice(e.indexOf(":") + 1).trim()));
    const ok = !crash && !bad.length && !raw.length && !b.faults.length && ms < 60000;
    if (!ok) record.push(`#${k} ${did.join(" + ")}: ${JSON.stringify({ crash, bad, raw, faults: b.faults, s: +(ms / 1000).toFixed(1) })}`);
    console.log(`  fuzz #${k} ${did.join(" + ")}: ${ok ? "fine" : "BAD"} ${(ms / 1000).toFixed(1)} s, ${errs.length} refused`);
  }
  for (const line of record) console.log("  " + line);
  check(`fuzz: ${N} random edits (seed ${process.argv[4] ?? 7}): no crash, no unsound body, no raw message, none over 60 s`, record.length === 0, `${record.length} bad`);
  const a = await buildApart(copyOf(base));
  check("fuzz: then the model as it was, exactly", a.errs.length === base0Errs && Object.keys(V0).every((k) => near(V0[k], a.vols[k], 1e-6 * Math.max(1, V0[k]))), a.errs);
  finish();
}
