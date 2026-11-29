// Run: npx tsx tests/simenclosure.test.ts
// An electronics enclosure built the way a person would: a base and a lid, each step checked against the volume
// worked out by hand. Then the finished model is edited (sizes changed one at a time and together, set to their
// ends, a middle step taken out, steps turned off), exported and read back in, and edited at random.
//
// The base: a box with rounded corners, shelled open at the top, its bottom pushed down, a lip round the rim,
// four screw posts (one, patterned), a rib across the floor, a row of vents, a slot for a snap hook, two mounting
// tabs (one mirrored) with holes through them, a threaded cable gland with its bore, a drain hole put in and
// taken out again.
// The lid: a box shelled open at the bottom, its top edge bevelled, a groove for the lip, counterbored and
// countersunk screw holes (patterned), engraved letters, a raised pad (projected edges then a face moved), a
// tapered button, a drafted button, a knob (cut to a strip, a mark wrapped round it), a button with its top
// scaled, a post raised to a construction plane with one edge rounded from one size to another, snap hooks
// (one, mirrored), a hole cut through everything, a copy split in two and joined again.
// Beside them: feet (scaled, patterned round an axis) and a cap (a surface filled down to a plane).
import { readFileSync } from "node:fs";
import opentype from "opentype.js";
import type { Shape3D } from "replicad";
import { regenerate, exportBodies, resetKernel, withFreshKernel } from "../src/kernel/engine";
import opencascade from "replicad-opencascadejs";
import { getOC, setOC } from "replicad";
import { arrangement, materialRegions, regionRef } from "../src/sketch/regions";
import { textOutlines } from "../src/sketch/textLayout";
import type { EdgeRef, FaceRef, Feature, PlaneDef, SketchEntity, Vec3 } from "../src/doc/types";
import { bodies, check, circle, done, health, line, near, profile, rect, sketch, XY } from "./kit";
import { forgetFaceSums, measureVolume } from "../src/kernel/ocFree";

// The volume to a millionth, as the app measures it (the quick one is a few tenths off on letters).
const volume = (s: Shape3D | undefined) => (s ? Math.abs(measureVolume(s)) : 0);

const PI = Math.PI;
const A = (w: number, d: number, r: number) => w * d - (4 - PI) * r * r; // a rounded rectangle's area
const strip = (r: number, a: number) => 2 * (a * Math.sqrt(r * r - a * a) + r * r * Math.asin(a / r)); // a circle cut to |x| <= a

const font = (() => {
  const b = readFileSync(new URL("../node_modules/@fontsource/roboto/files/roboto-latin-400-normal.woff", import.meta.url));
  return (opentype as any).parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
})();

// ---------------------------------------------------------------- the sizes
const P0 = {
  W: 80, D: 60, H: 30, T: 2, R: 5, DZ: 1,
  IN: 10, BD: 6, BH: 10, BHo: 2.5, BHD: 8,
  RT: 2, RH: 8,
  VW: 2, VH: 10, VS: 8, VN: 4,
  LW: 1, LHt: 1.5, C: 0.2,
  TL: 10, TW: 40, TT: 3, THD: 4, TR: 2,
  GR: 6, GL: 8, GZ: 15, GHD: 6, PITCH: 1,
  LZ: 40, LH: 8, CH: 0.5,
  KR: 8, KH: 10, KA: 6,
};
type Params = typeof P0;

/** The faces and edges a person tapped, saved the first time (they are not picked again when sizes change). */
type Refs = Record<string, any>;
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const faceRef = (body: string, f: any): FaceRef => ({ body, center: f.center, normal: f.normal, area: f.area, step: f.step, curve: f.curve });
const edgeRef = (body: string, e: any): EdgeRef => ({ body, mid: e.mid, dir: e.dir, length: e.length, steps: e.steps, curves: e.curves });

interface Stage { label: string; at: number; exp: Record<string, number>; tol: number }

/**
 * The whole model for the sizes P. Faces and edges are picked on the model as it is when the step is put on
 * (and kept in `refs`); `stages` gets, after each step, how far the list goes and the volumes it should have.
 */
async function build(P: Params, refs: Refs, stages?: Stage[]) {
  const fs: Feature[] = [];
  const exp: Record<string, number> = {};
  let tol = 1e-4;
  const stage = (label: string, t = 1e-4) => { tol = Math.max(t, 1e-4); stages?.push({ label, at: fs.length, exp: { ...exp }, tol }); };
  const mesh = async (body: string) => {
    const r: any = await regenerate(structuredClone(fs));
    const m = r.bodies.find((b: any) => b.id === body);
    if (!m) throw new Error(`no body ${body} at step ${fs.length}: ${r.bodies.map((b: any) => b.id)} ${r.errors.map((e: any) => e.message)}`);
    return { m, r };
  };
  const face = async (key: string, body: string, pick: (f: any) => boolean) => {
    if (!refs[key]) {
      const { m } = await mesh(body);
      const f = m.faces.find(pick);
      if (!f) throw new Error(`no face for ${key}`);
      refs[key] = faceRef(body, f);
    }
    return refs[key] as FaceRef;
  };
  const faces = async (key: string, body: string, pick: (f: any) => boolean) => {
    if (!refs[key]) {
      const { m } = await mesh(body);
      refs[key] = m.faces.filter(pick).map((f: any) => faceRef(body, f));
    }
    return refs[key] as FaceRef[];
  };
  const edges = async (key: string, body: string, pick: (e: any) => boolean) => {
    if (!refs[key]) {
      const { m } = await mesh(body);
      refs[key] = m.edges.filter((e: any) => !e.seam && pick(e)).map((e: any) => edgeRef(body, e));
    }
    return refs[key] as EdgeRef[];
  };
  const cplane = async (key: string, id: string) => {
    if (!refs[key]) {
      const r: any = await regenerate(structuredClone(fs));
      refs[key] = r.planes.find((p: any) => p.id === id)?.plane;
      if (!refs[key]) throw new Error(`no plane ${id}`);
    }
    return refs[key] as PlaneDef;
  };
  const add = (...f: any[]) => fs.push(...(f as Feature[]));
  const { W, D, H, T, R, DZ, IN } = P;
  const Wi = W - 2 * T, Di = D - 2 * T, Ri = R - T;

  // ============================================================ the base
  const sBase = sketch("sBase", XY(0), [rect("br", 0, 0, W, D)]);
  add(sBase, { id: "Base", name: "Base", type: "extrude", source: profile("sBase", (sBase as any).entities), distance: H, mode: "new" });
  exp.Base = W * D * H;
  stage("base: a block W x D x H");
  add({ id: "BaseCorners", name: "Round the corners", type: "fillet", radius: R,
    edges: await edges("baseCorners", "Base", (e) => Math.abs(e.dir[2]) > 0.99 && (near(e.mid[0], 0) || near(e.mid[0], W)) && (near(e.mid[1], 0) || near(e.mid[1], D))) });
  exp.Base = A(W, D, R) * H;
  stage("base: its four upright corners rounded R");
  add({ id: "BaseShell", name: "Shell", type: "shell", body: "Base", thickness: T, faces: [await face("baseTop", "Base", (f) => f.normal[2] > 0.999 && near(f.center[2], H))] });
  exp.Base -= A(Wi, Di, Ri) * (H - T);
  stage("base: shelled T thick, open at the top");
  add({ id: "Drop", name: "Move face", type: "moveFace", face: await face("baseBottom", "Base", (f) => f.normal[2] < -0.999 && near(f.center[2], 0)), translate: [0, 0, -DZ] });
  exp.Base += A(W, D, R) * DZ;
  stage("base: its bottom pushed down DZ (the floor thicker)");
  add({ id: "Lip", name: "Lip", type: "lip", kind: "lip", side: "inside", width: P.LW, height: P.LHt, clearance: P.C, faces: [await face("baseRim", "Base", (f) => f.normal[2] > 0.999 && near(f.center[2], H, 1e-3))] });
  exp.Base += (A(Wi + 2 * P.LW, Di + 2 * P.LW, Ri + P.LW) - A(Wi, Di, Ri)) * P.LHt;
  stage("base: a lip inside the rim");
  const floor = await face("baseFloor", "Base", (f) => f.normal[2] > 0.999 && near(f.center[2], T, 1e-3));
  add({ id: "K1", name: "Boss", type: "boss", face: floor, at: [IN, IN, T], size: "M3", fit: "screw", diameter: P.BD, height: P.BH, hole: P.BHo, holeDepth: P.BHD, ribs: 0, ribThickness: 1.2, ribReach: 5 });
  const post = PI * (P.BD / 2) ** 2 * P.BH - PI * (P.BHo / 2) ** 2 * Math.min(P.BHD, P.BH);
  exp.Base += post;
  stage("base: one screw post");
  add({ id: "Kx", name: "Pattern", type: "transform", bodies: ["Base"], copy: true, steps: ["K1"], op: { kind: "linear", dir: [1, 0, 0], spacing: W - 2 * IN, count: 2 } });
  exp.Base += post;
  stage("base: the post patterned along X (two)");
  add({ id: "Ky", name: "Pattern", type: "transform", bodies: ["Base"], copy: true, steps: ["K1", "Kx"], op: { kind: "linear", dir: [0, 1, 0], spacing: D - 2 * IN, count: 2 } });
  exp.Base += 2 * post;
  stage("base: both patterned along Y (four)");
  add(sketch("sRib", XY(T), [line("rl", [IN + 10, D / 2], [W - IN - 10, D / 2])]),
    { id: "Rib", name: "Rib", type: "rib", path: { kind: "sketch", sketch: "sRib", entities: ["rl"] }, thickness: P.RT, height: P.RH, extend: true });
  exp.Base += Wi * P.RT * P.RH;
  stage("base: a rib across the floor, run on to both walls");
  const yz: PlaneDef = { origin: [W, 0, 0], xDir: [0, 1, 0], normal: [1, 0, 0] };
  const v0 = D / 2 - ((P.VN - 1) / 2) * P.VS - P.VW / 2;
  const sVent = sketch("sVent", yz, [rect("vr", v0, 15, v0 + P.VW, 15 + P.VH)]);
  add(sVent, { id: "Vent", name: "Vent", type: "extrude", source: profile("sVent", (sVent as any).entities), distance: -3, mode: "cut", target: "Base" });
  exp.Base -= P.VW * P.VH * T;
  stage("base: one vent through the end wall");
  add({ id: "VentPat", name: "Pattern", type: "transform", bodies: ["Base"], copy: true, steps: ["Vent"], op: { kind: "linear", dir: [0, 1, 0], spacing: P.VS, count: P.VN } });
  exp.Base -= (P.VN - 1) * P.VW * P.VH * T;
  stage("base: the vent patterned (VN of them)");
  add({ id: "Slot", name: "Snap slot", type: "snap", kind: "slot", face: await face("baseInnerWall", "Base", (f) => f.normal[1] > 0.999 && near(f.center[1], T, 1e-3)), at: [W / 2, T, 18],
    length: 8, width: 5, thickness: 1.6, overhang: 1.2, hookHeight: 2, angle: 0, clearance: P.C });
  exp.Base -= (5 + 2 * P.C) * (2 + 2 * P.C) * (1.2 + P.C);
  stage("base: a slot for a snap hook in the inside wall");
  const xz: PlaneDef = { origin: [0, D / 2, 0], xDir: [1, 0, 0], normal: [0, -1, 0] };
  const sTab = sketch("sTab", xz, [rect("tr", -P.TL, -DZ, 0, -DZ + P.TT)]);
  add(sTab, { id: "Tab", name: "Tab", type: "extrude", source: profile("sTab", (sTab as any).entities), distance: P.TW / 2, symmetric: true, mode: "join", target: "Base" });
  exp.Base += P.TL * P.TT * P.TW;
  stage("base: a mounting tab, both ways from the middle");
  add({ id: "TabHole", name: "Hole", type: "hole", face: await face("tabTop", "Base", (f) => f.normal[2] > 0.999 && near(f.center[2], -DZ + P.TT, 1e-3) && f.center[0] < 0),
    at: [-P.TL / 2, D / 2, -DZ + P.TT], diameter: P.THD, through: true, depth: 0, head: "none", headDiameter: 0, headDepth: 0 });
  exp.Base -= PI * (P.THD / 2) ** 2 * P.TT;
  stage("base: a plain hole through the tab");
  add({ id: "TabMirror", name: "Mirror", type: "transform", bodies: ["Base"], copy: true, steps: ["Tab", "TabHole"], op: { kind: "mirror", plane: { origin: [W / 2, 0, 0], normal: [1, 0, 0], xDir: [0, 1, 0] } } });
  exp.Base += P.TL * P.TT * P.TW - PI * (P.THD / 2) ** 2 * P.TT;
  stage("base: the tab and its hole mirrored to the other end");
  add({ id: "TabRound", name: "Round the tabs", type: "fillet", radius: P.TR,
    edges: await edges("tabCorners", "Base", (e) => Math.abs(e.dir[2]) > 0.99 && (near(e.mid[0], -P.TL) || near(e.mid[0], W + P.TL)) && near(Math.abs(e.mid[1] - D / 2), P.TW / 2)) });
  exp.Base -= 4 * (1 - PI / 4) * P.TR ** 2 * P.TT;
  stage("base: the tabs' four outer corners rounded");
  const back: PlaneDef = { origin: [0, D, 0], xDir: [-1, 0, 0], normal: [0, 1, 0] };
  const sGland = sketch("sGland", back, [circle("gc", -W / 2, P.GZ, P.GR)]);
  add(sGland, { id: "Gland", name: "Gland", type: "extrude", source: profile("sGland", (sGland as any).entities), distance: P.GL, mode: "join", target: "Base" });
  exp.Base += PI * P.GR ** 2 * P.GL;
  stage("base: a cable gland out of the back wall");
  add({ id: "GlandHole", name: "Hole", type: "hole", face: await face("glandEnd", "Base", (f) => f.normal[1] > 0.999 && near(f.center[1], D + P.GL, 1e-3)),
    at: [W / 2, D + P.GL, P.GZ], diameter: P.GHD, through: false, depth: P.GL + T, head: "none", headDiameter: 0, headDepth: 0 });
  exp.Base -= PI * (P.GHD / 2) ** 2 * (P.GL + T);
  stage("base: the gland bored through to the inside (blind hole, as deep as gland and wall)");
  // An outside thread: it takes away less than the ring between the crests and the roots (ISO: 0.6134 P deep).
  const ring = PI * (P.GR ** 2 - (P.GR - 0.6134 * P.PITCH) ** 2) * P.GL;
  add({ id: "GlandThread", name: "Thread", type: "thread", pitch: P.PITCH, round: { r: P.GR, hole: false },
    face: await face("glandSide", "Base", (f) => f.round && !f.round.hole && near(f.round.r, P.GR, 1e-3) && f.center[1] > D) });
  stage("base: the gland threaded (volume checked apart)", 1e9);
  add({ id: "Drain", name: "Hole", type: "hole", face: await face("baseBottom2", "Base", (f) => f.normal[2] < -0.999 && near(f.center[2], -DZ, 1e-3) && f.center[0] > 0 && f.center[0] < W),
    at: [W / 2, D / 2 + 10, -DZ], diameter: 3, through: false, depth: 1.5, head: "none", headDiameter: 0, headDepth: 0 });
  stage("base: a drain hole 1.5 deep in the bottom (volume checked apart)", 1e9);
  add({ id: "NoDrain", name: "Delete", type: "deleteGeom", body: "Base", edges: [], vertices: [],
    faces: await faces("drainFaces", "Base", (f) => f.step === "Drain") });
  stage("base: the drain's faces deleted (volume checked apart)", 1e9);

  // ============================================================ the lid
  const top = P.LZ + P.LH;
  const sLid = sketch("sLid", XY(P.LZ), [rect("lr", 0, 0, W, D)]);
  add(sLid, { id: "Lid", name: "Lid", type: "extrude", source: profile("sLid", (sLid as any).entities), distance: P.LH, mode: "new" });
  exp.Lid = W * D * P.LH;
  add({ id: "LidCorners", name: "Round the corners", type: "fillet", radius: R,
    edges: await edges("lidCorners", "Lid", (e) => Math.abs(e.dir[2]) > 0.99 && (near(e.mid[0], 0) || near(e.mid[0], W)) && (near(e.mid[1], 0) || near(e.mid[1], D))) });
  exp.Lid = A(W, D, R) * P.LH;
  add({ id: "LidShell", name: "Shell", type: "shell", body: "Lid", thickness: T, faces: [await face("lidBottom", "Lid", (f) => f.normal[2] < -0.999 && near(f.center[2], P.LZ))] });
  exp.Lid -= A(Wi, Di, Ri) * (P.LH - T);
  stage("lid: a rounded box shelled open at the bottom");
  add({ id: "LidEdge", name: "Bevel the top", type: "chamfer", radius: P.CH,
    edges: await edges("lidTopEdges", "Lid", (e) => near(e.mid[2], top, 1e-4)) });
  exp.Lid -= (P.CH ** 2 / 2) * (2 * (W - 2 * R) + 2 * (D - 2 * R) + 2 * PI * (R - P.CH / 3));
  stage("lid: the top face's edges bevelled (lines and arcs)");
  const gW = P.LW + P.C;
  add({ id: "Groove", name: "Groove", type: "lip", kind: "groove", side: "inside", width: P.LW, height: P.LHt, clearance: P.C,
    faces: [await face("lidRim", "Lid", (f) => f.normal[2] < -0.999 && near(f.center[2], P.LZ, 1e-3))] });
  exp.Lid -= (A(Wi + 2 * gW, Di + 2 * gW, Ri + gW) - A(Wi, Di, Ri)) * (P.LHt + P.C);
  stage("lid: a groove for the lip in its rim");
  const lidTop = await face("lidTop", "Lid", (f) => f.normal[2] > 0.999 && near(f.center[2], top, 1e-3));
  add({ id: "CB", name: "Hole", type: "hole", face: lidTop, at: [IN, IN, top], size: "M3", diameter: 3.4, through: true, depth: 0, head: "counterbore", headDiameter: 6.5, headDepth: 1 });
  const cb = PI * 3.25 ** 2 * 1 + PI * 1.7 ** 2 * (T - 1);
  exp.Lid -= cb;
  stage("lid: a counterbored hole through the top");
  add({ id: "CBPat", name: "Hole pattern", type: "transform", bodies: ["Lid"], copy: false, op: { kind: "linear", dir: [1, 0, 0], spacing: W - 2 * IN, count: 2 },
    hole: await face("cbWall", "Lid", (f) => f.round?.hole && near(f.round.r, 1.7, 1e-3)) });
  exp.Lid -= cb;
  stage("lid: the counterbored hole patterned");
  add({ id: "CS", name: "Hole", type: "hole", face: lidTop, at: [IN, D - IN, top], size: "M3", diameter: 3.4, through: true, depth: 0, head: "countersink", headDiameter: 6.4, headDepth: 0 });
  const s = 1.5;
  const cs = (PI * s / 3) * (3.2 ** 2 + 3.2 * 1.7 + 1.7 ** 2) + PI * 1.7 ** 2 * (T - s);
  exp.Lid -= cs;
  stage("lid: a countersunk hole through the top");
  add({ id: "CSPat", name: "Hole pattern", type: "transform", bodies: ["Lid"], copy: false, op: { kind: "linear", dir: [1, 0, 0], spacing: W - 2 * IN, count: 2 },
    hole: await face("csWall", "Lid", (f) => f.round?.hole && near(f.round.r, 1.7, 1e-3) && f.center[1] > D / 2) });
  exp.Lid -= cs;
  stage("lid: the countersunk hole patterned");
  const word = textOutlines(font, "SG", [IN + 8, D / 2 - 3], 6, 0, "center").map((e: any, i: number) => ({ ...e, id: `t${i}` })) as SketchEntity[];
  const letters = materialRegions(arrangement(word));
  const wordArea = letters.reduce((a, r) => a + Math.abs(r.area ?? 0), 0);
  add(sketch("sText", XY(top), word), { id: "Engrave", name: "Engrave", type: "extrude", source: { kind: "profile", sketch: "sText", regions: letters.map(regionRef) }, distance: -0.5, mode: "cut", target: "Lid" });
  exp.Lid -= wordArea * 0.5;
  stage("lid: letters engraved 0.5 deep", wordArea * 0.5 * 0.005);
  const sPad = sketch("sPad", XY(top), [rect("pr", W - 25, D / 2 - 5, W - 15, D / 2 + 5)]);
  add(sPad, { id: "Imp", name: "Project as edge", type: "imprint", body: "Lid", source: profile("sPad", (sPad as any).entities) });
  stage("lid: a square projected onto the top (volume as it was)");
  add({ id: "Pad", name: "Move face", type: "moveFace", translate: [0, 0, 0.5], face: await face("padFace", "Lid", (f) => f.normal[2] > 0.999 && near(f.center[2], top, 1e-3) && near(f.area, 100, 1e-3)) });
  exp.Lid += 100 * 0.5;
  stage("lid: the projected square raised 0.5 (a pad)");
  const sTaper = sketch("sTaper", XY(top), [rect("tp", W - 28, D - 16, W - 22, D - 10)]);
  add(sTaper, { id: "Taper", name: "Tapered button", type: "extrude", source: profile("sTaper", (sTaper as any).entities), distance: 3, mode: "join", target: "Lid", taper: 0.5 });
  exp.Lid += (3 / 3) * (36 + 9 + 18);
  stage("lid: a square button tapered to half its size");
  const sDraft = sketch("sDraft", XY(top), [circle("dc", W / 2, IN, 3)]);
  add(sDraft, { id: "Draft", name: "Drafted button", type: "extrude", source: profile("sDraft", (sDraft as any).entities), distance: 2, mode: "join", target: "Lid", draft: 10 });
  const r2 = 3 - 2 * Math.tan((10 * PI) / 180);
  exp.Lid += ((PI * 2) / 3) * (9 + 3 * r2 + r2 * r2);
  stage("lid: a round button with 10 degrees of draft");
  const sKnob = sketch("sKnob", XY(top), [circle("kc", W / 2, D / 2, P.KR)]);
  add(sKnob, { id: "Knob", name: "Knob", type: "extrude", source: profile("sKnob", (sKnob as any).entities), distance: P.KH, mode: "new" });
  const sStrip = sketch("sStrip", XY(top), [rect("ks", W / 2 - P.KA, D / 2 - P.KR - 1, W / 2 + P.KA, D / 2 + P.KR + 1)]);
  add(sStrip, { id: "KnobCut", name: "Knob flats", type: "extrude", source: profile("sStrip", (sStrip as any).entities), distance: P.KH, mode: "intersect", target: "Knob" });
  exp.Knob = strip(P.KR, P.KA) * P.KH;
  stage("knob: a cylinder cut to a strip (extrude, intersect)");
  const front: PlaneDef = { origin: [W / 2, D / 2 - P.KR, top + P.KH / 2], xDir: [1, 0, 0], normal: [0, -1, 0] };
  const sMark = sketch("sMark", front, [rect("mk", -2, -3, 2, 3)]);
  add(sMark, { id: "Mark", name: "Wrap & emboss", type: "wrap", source: profile("sMark", (sMark as any).entities), height: 0.5,
    face: await face("knobFront", "Knob", (f) => f.round && !f.round.hole && f.center[1] < D / 2) });
  exp.Knob += (6 * 4 * (2 * P.KR * 0.5 + 0.25)) / (2 * P.KR);
  stage("knob: a mark wrapped round its front, raised 0.5", 0.01);
  add({ id: "KnobOn", name: "Join", type: "boolean", op: "union", target: "Lid", tools: ["Knob"] });
  exp.Lid += exp.Knob;
  delete exp.Knob;
  stage("lid: the knob joined to it");
  const sBtn = sketch("sBtn", XY(top), [rect("bt", 25, D - 18, 35, D - 8)]);
  add(sBtn, { id: "Btn", name: "Button", type: "extrude", source: profile("sBtn", (sBtn as any).entities), distance: 5, mode: "new" });
  add({ id: "BtnTop", name: "Scale face", type: "scaleFace", u: [1, 0, 0], factors: [0.5, 0.5], face: await face("btnTop", "Btn", (f) => f.normal[2] > 0.999) });
  exp.Btn = (5 / 3) * (100 + 25 + 50);
  stage("button: its top face scaled to half");
  add({ id: "BtnOn", name: "Join", type: "boolean", op: "union", target: "Lid", tools: ["Btn"] });
  exp.Lid += exp.Btn;
  delete exp.Btn;
  stage("lid: the button joined");
  add({ id: "PTop", name: "Plane", type: "plane", plane: XY(top + 6), face: lidTop, offset: 6 });
  const sPost = sketch("sPost", XY(top), [rect("po", W - 25, 8, W - 20, 13)]);
  add(sPost, { id: "Post", name: "Post", type: "extrude", source: profile("sPost", (sPost as any).entities), distance: 2, mode: "new" });
  add({ id: "PostUp", name: "Replace face", type: "replaceFace", face: await face("postTop", "Post", (f) => f.normal[2] > 0.999), plane: await cplane("pTop", "PTop") });
  // (The plane is kept as it was picked: it does not follow the construction plane when the lid moves.)
  exp.Post = 25 * (refs.pTop.origin[2] - top);
  stage("post: its top moved up to a plane 6 over the lid");
  // A variable round: radius 0.5 to 1.5 along one top edge, about (1 - pi/4) L (r1^2 + r1 r2 + r2^2) / 3 taken.
  add({ id: "PostRound", name: "Round one edge", type: "fillet", radius: 0.5, radius2: 1.5,
    edges: await edges("postEdge", "Post", (e) => near(e.mid[2], top + 6, 1e-3) && near(e.mid[1], 8, 1e-3)) });
  exp.Post -= (1 - PI / 4) * 5 * (0.25 + 0.75 + 2.25) / 3;
  stage("post: one edge rounded 0.5 to 1.5", 0.05);
  add({ id: "PostOn", name: "Join", type: "boolean", op: "union", target: "Lid", tools: ["Post"] });
  exp.Lid += exp.Post;
  delete exp.Post;
  stage("lid: the post joined", 0.05);
  add({ id: "Hook", name: "Snap hook", type: "snap", kind: "hook", face: await face("lidUnder", "Lid", (f) => f.normal[2] < -0.999 && near(f.center[2], top - T, 1e-3)),
    at: [20, 12, top - T], length: 8, width: 5, thickness: 1.6, overhang: 1.2, hookHeight: 2, angle: 0, clearance: 0 });
  const arm: [number, number][] = [[-0.8, 0], [0.8, 0], [0.8, 8], [2, 8], [2, 8.5], [0, 10], [-0.8, 10]];
  const armArea = Math.abs(arm.reduce((a, p, i) => a + p[0] * arm[(i + 1) % arm.length][1] - arm[(i + 1) % arm.length][0] * p[1], 0)) / 2;
  exp.Lid += armArea * 5;
  stage("lid: a snap hook under the top");
  add({ id: "HookMirror", name: "Mirror", type: "transform", bodies: ["Lid"], copy: true, steps: ["Hook"], op: { kind: "mirror", plane: { origin: [W / 2, 0, 0], normal: [1, 0, 0], xDir: [0, 1, 0] } } });
  exp.Lid += armArea * 5;
  stage("lid: the hook mirrored");
  const sPin = sketch("sPin", XY(top), [circle("pc", W - IN, D / 2, 1.5)]);
  add(sPin, { id: "PinHole", name: "Cut through", type: "extrude", source: profile("sPin", (sPin as any).entities), distance: -1, extent: "through", mode: "cut", target: "Lid" });
  exp.Lid -= PI * 2.25 * T;
  stage("lid: a pin hole cut through all");

  // ============================================================ split and joined again
  add({ id: "LidCopy", name: "Copy", type: "transform", bodies: ["Lid"], copy: true, op: { kind: "move", translate: [200, 0, 0] } });
  exp["LidCopy:Lid:0"] = exp.Lid;
  stage("a copy of the lid, moved 200 along X");
  add({ id: "Halves", name: "Split", type: "split", body: "LidCopy:Lid:0", plane: { origin: [200 + W / 2 + 3, 0, 0], normal: [1, 0, 0], xDir: [0, 1, 0] } });
  stage("the copy split in two (volumes checked apart)", 1e9);
  add({ id: "Again", name: "Join", type: "boolean", op: "union", target: "LidCopy:Lid:0", tools: ["Halves"] });
  stage("the halves joined again: the lid's volume");

  // ============================================================ feet and cap
  add({ id: "Ax", name: "Axis", type: "axis", origin: [W / 2, D / 2, 0], dir: [0, 0, 1] });
  const sFoot = sketch("sFoot", XY(-DZ - 2), [circle("fc", W / 2 + 25, D / 2, 4)]);
  add(sFoot, { id: "Foot", name: "Foot", type: "extrude", source: profile("sFoot", (sFoot as any).entities), distance: 2, mode: "new" });
  add({ id: "FootBig", name: "Scale", type: "transform", bodies: ["Foot"], copy: false, op: { kind: "scale", center: [W / 2 + 25, D / 2, -DZ - 2], factor: 1.5 } });
  exp.Foot = PI * 16 * 2 * 3.375;
  stage("a foot, scaled 1.5 (3.375 times the volume)");
  add({ id: "Feet", name: "Pattern", type: "transform", bodies: ["Foot"], copy: true, op: { kind: "circular", axis: { origin: [W / 2, D / 2, 0], dir: [0, 0, 1], ref: { kind: "axis", feature: "Ax" } }, count: 4, angle: 360 } });
  for (let k = 0; k < 3; k++) exp[`Feet:Foot:${k}`] = exp.Foot;
  stage("the foot patterned round the axis (four)");
  add(sketch("sCap", XY(80), [line("c1", [150, 0], [160, 0]), line("c2", [160, 0], [160, 10]), line("c3", [160, 10], [150, 10]), line("c4", [150, 10], [150, 0])]),
    { id: "Cap", name: "Fill", type: "fill", boundary: [{ kind: "sketch", sketch: "sCap", entities: ["c1", "c2", "c3", "c4"] }] });
  add({ id: "CapSolid", name: "Fill to plane", type: "fillToPlane", body: "Cap", plane: XY(70) });
  exp.Cap = 1000;
  stage("a square surface filled down to a plane 10 below");
  return { fs, exp, ring, wordArea };
}

export { build, P0 };
export type { Params, Refs };

// (SIM_SKIP_ALL: only the model, for scratch files that import it.)
if (!process.env.SIM_SKIP_ALL) {
// A rebuild as the app does it: the engine loaded afresh when it breaks down (it never gives memory back, and a
// long run of rebuilds fills it), and the rebuild tried once more.
let restarts = 0;
// As the app's worker does: past 1200 MB a fresh engine before the step (this kernel gives no memory back, and
// two hundred rebuilds of the whole model in one engine ran it out - its breakdowns were that, not the steps).
const rebuild = async (fs: Feature[]) => {
  if (((getOC() as any).wasmMemory?.buffer.byteLength ?? 0) / 2 ** 20 > 1200) {
    setOC(await (opencascade as unknown as () => Promise<any>)());
    resetKernel();
  }
  return withFreshKernel(async () => { restarts++; setOC(await (opencascade as unknown as () => Promise<any>)()); }, () => regenerate(fs));
};

// ---------------------------------------------------------------- built step by step
const sound = (s: Shape3D | undefined) => !!s && health(s).healthy && health(s).solids === 1;
const bad = (m: string) => /undefined|NaN|null|\[object|Cannot read|Standard_|BRep|StdFail|TopoDS|gp_|is not a function/.test(m);
const refs: Refs = {};
const stages: Stage[] = [];
const t0 = Date.now();
// (SIM_P: other sizes for the step-by-step build, to find which step an edit upsets; SIM_STAGES_ONLY: stop after it.)
const PS = { ...P0, ...JSON.parse(process.env.SIM_P ?? "{}") } as Params;
if (process.env.SIM_P) await build(P0, refs); // (the faces picked on the model as first built)
const built = await build(PS, refs, stages);
console.log(`built in ${((Date.now() - t0) / 1000).toFixed(1)} s, ${built.fs.length} steps`);
const FS = built.fs;
let prevGot: Record<string, number> = {};
let prevExp: Record<string, number> = {};
let threaded = 0;
let threadTook = 0;
for (const st of stages) {
  const r: any = await rebuild(structuredClone(FS.slice(0, st.at)));
  const bs = bodies();
  const errs = r.errors.map((e: any) => `${e.featureId}: ${e.message}`);
  const got: Record<string, number> = {};
  for (const id of Object.keys(st.exp)) got[id] = volume(bs.get(id) as Shape3D);
  const allSound = Object.keys(st.exp).every((id) => sound(bs.get(id) as Shape3D));
  // Each step by what it changed (a step that went wrong earlier does not fail every later one).
  const delta = (id: string) => (id === "LidCopy:Lid:0" && !(id in prevGot) ? [got[id], prevGot.Lid] : id in prevGot && id in prevExp ? [got[id] - prevGot[id], st.exp[id] - prevExp[id]] : [got[id], st.exp[id]]);
  const exact = Object.keys(st.exp).every((id) => { const [g, w] = delta(id); return near(g, w, st.tol); });
  const diff = Object.keys(st.exp).filter((id) => { const [g, w] = delta(id); return !near(g, w, 1e-4); }).map((id) => { const [g, w] = delta(id); return `${id} ${g.toFixed(4)} want ${w.toFixed(4)}`; }).join("; ");
  check(st.label, !errs.length && allSound && exact, `${diff} ${errs.join("; ")}${allSound ? "" : " UNSOUND"}`);
  // The steps whose volume is checked apart.
  if (st.label.startsWith("base: the gland threaded")) {
    const took = prevGot.Base - got.Base;
    check("  the thread takes some of the ring between its crests and roots, not all", took > 0.3 * built.ring && took < 0.75 * built.ring, `${took.toFixed(3)} of ${built.ring.toFixed(3)}`);
    threaded = got.Base;
    threadTook = took;
  }
  if (st.label.startsWith("base: a drain")) check("  the drain takes pi r^2 x 1.5", near(got.Base, threaded - PI * 2.25 * 1.5, 1e-4), `${threaded - got.Base} ${PI * 2.25 * 1.5}`);
  if (st.label.startsWith("base: the drain's faces deleted")) check("  deleting the drain's faces gives back the base as it was", near(got.Base, threaded, 1e-4), `${got.Base} ${threaded}`);
  if (st.label.startsWith("the copy split")) {
    const a = volume(bs.get("LidCopy:Lid:0") as Shape3D), b = volume(bs.get("Halves") as Shape3D);
    check("  two pieces whose volumes add up to the lid", bs.has("Halves") && near(a + b, prevGot["LidCopy:Lid:0"], 1e-4) && sound(bs.get("Halves") as Shape3D), `${a} + ${b} = ${a + b} want ${prevGot["LidCopy:Lid:0"]}`);
    got["LidCopy:Lid:0"] = prevGot["LidCopy:Lid:0"];
  }
  prevGot = got;
  prevExp = st.exp;
}
const full: any = await rebuild(structuredClone(FS));
const V0: Record<string, number> = {};
for (const [id, s] of bodies()) V0[id] = volume(s as Shape3D);
check("the finished model: no errors, every body sound", !full.errors.length && [...bodies().values()].every((s) => health(s as Shape3D).healthy), `${full.errors.map((e: any) => e.message)} ${Object.keys(V0)}`);
console.log("bodies", JSON.stringify(Object.fromEntries(Object.entries(V0).map(([k, v]) => [k, +v.toFixed(3)]))));

if (process.env.SIM_STAGES_ONLY) done();

// ---------------------------------------------------------------- bugs found, kept as checks
{
  // A hole pattern started from a counterbored hole's wall: each copy should be the whole hole, recess and all.
  const before = stages.find((x) => x.label.startsWith("lid: a counterbored hole through the top"))!;
  await rebuild(structuredClone(FS.slice(0, before.at)));
  const one = volume(bodies().get("Lid") as Shape3D);
  const pat = stages.find((x) => x.label.startsWith("lid: the counterbored hole patterned"))!;
  await rebuild(structuredClone(FS.slice(0, pat.at)));
  const two = volume(bodies().get("Lid") as Shape3D);
  const cb = PI * 3.25 ** 2 + PI * 1.7 ** 2;
  check("BUG hole pattern of a counterbored hole: the copy has its counterbore too", near(one - two, cb, 1e-3), `the copy took ${(one - two).toFixed(4)}, the hole takes ${cb.toFixed(4)}`);
  // The same hole repeated as a feature (its step picked, not its wall): the whole hole is copied.
  const asStep = [...FS.slice(0, before.at), { id: "CBRep", name: "Pattern", type: "transform", bodies: ["Lid"], copy: true, steps: ["CB"], op: { kind: "linear", dir: [1, 0, 0], spacing: 60, count: 2 } } as Feature];
  const r: any = await rebuild(structuredClone(asStep));
  const v = volume(bodies().get("Lid") as Shape3D);
  check("  a pattern of the hole's step instead: the copy is the whole counterbored hole", !r.errors.length && near(one - v, cb, 1e-3), `${(one - v).toFixed(4)} ${r.errors.map((e: any) => e.message)}`);
}
{
  // Replace Face onto a face of another body standing a little way off: the face should move onto its plane.
  const fsL: Feature[] = [sketch("a", XY(0), [rect("a1", 55, 8, 60, 13)]), sketch("b", XY(0), [rect("b1", 100, 0, 110, 10)])];
  fsL.push({ id: "Post", name: "Post", type: "extrude", source: profile("a", (fsL[0] as any).entities), distance: 2, mode: "new" } as Feature);
  fsL.push({ id: "Shelf", name: "Shelf", type: "extrude", source: profile("b", (fsL[1] as any).entities), distance: 6, mode: "new" } as Feature);
  const r: any = await rebuild(structuredClone(fsL));
  const pt = r.bodies.find((b: any) => b.id === "Post").faces.find((f: any) => f.normal[2] > 0.999);
  const st = r.bodies.find((b: any) => b.id === "Shelf").faces.find((f: any) => f.normal[2] > 0.999);
  const rf = { id: "rf", name: "Replace face", type: "replaceFace", face: faceRef("Post", pt), plane: st.plane, target: faceRef("Shelf", st) } as Feature;
  const a: any = await rebuild(structuredClone([...fsL, rf]));
  const v = volume(bodies().get("Post") as Shape3D);
  check("BUG replace face onto the top of a body 40 away: the post is raised to it (25 x 6)", near(v, 150, 1e-6), `post ${v.toFixed(4)}, errors ${a.errors.map((e: any) => e.message)}`);
  const xy = { id: "rf", name: "Replace face", type: "replaceFace", face: faceRef("Post", pt), plane: { origin: [0, 0, 6], normal: [0, 0, 1], xDir: [1, 0, 0] } } as Feature;
  const b: any = await rebuild(structuredClone([...fsL, xy]));
  const w = volume(bodies().get("Post") as Shape3D);
  check("BUG replace face onto the XY plane moved up 6 (its origin far from the post): raised to it", near(w, 150, 1e-6), `post ${w.toFixed(4)}, errors ${b.errors.map((e: any) => e.message)}`);
}

{
  // The measure keeps each face's sums by a signature that a face with a hole centred in it shares with the same
  // face with a bigger or smaller hole: a plate with a 10 hole built, then the hole made 12, and a pad joined on
  // top (well away from the hole) is refused - its check measured the plate with the 10 hole's sums.
  const spline = { id: "sp", kind: "spline", points: [[-15, -15], [-10, -17], [-8, -12], [-12, -9]], closed: true, mode: "fit" } as unknown as SketchEntity;
  const plateWith = (s: number): Feature[] => {
    const plate = sketch("p", XY(0), [rect("o", -20, -20, 20, 20), rect("i", -s / 2, -s / 2, s / 2, s / 2)]);
    const pad = sketch("q", XY(5), [spline]);
    return [plate, { id: "P", name: "P", type: "extrude", source: profile("p", (plate as any).entities, (rs) => rs.filter((x) => Math.abs(x.a) > s * s + 1)), distance: 5, mode: "new" } as Feature,
      pad, { id: "Q", name: "Q", type: "extrude", source: profile("q", (pad as any).entities), distance: 1, mode: "join", target: "P" } as Feature];
  };
  forgetFaceSums();
  await rebuild(plateWith(10));
  const v10 = volume(bodies().get("P") as Shape3D);
  const r: any = await rebuild(plateWith(12));
  const v12 = volume(bodies().get("P") as Shape3D);
  check("BUG a plate's centred hole made 10 -> 12: the pad still joins and the plate loses 5 x (144 - 100)", !r.errors.length && near(v10 - v12, 220, 1e-6), `${(v10 - v12).toFixed(4)} ${r.errors.map((e: any) => e.message)}`);
  // The same in the enclosure: the lid's groove clearance 0.2 -> 0.3 (a centred outline in the rim), measured
  // with what is kept, against measured afresh.
  const { fs } = await build({ ...P0, C: 0.3 }, refs);
  await rebuild(structuredClone(FS));
  const was = volume(bodies().get("Lid") as Shape3D); // (the lid with the 0.2 groove measured: its faces' sums kept)
  await rebuild(structuredClone(fs));
  const kept = volume(bodies().get("Lid") as Shape3D);
  forgetFaceSums();
  const fresh = volume(bodies().get("Lid") as Shape3D);
  check("the groove's clearance changed: the lid's volume the same measured as kept or afresh", near(kept, fresh, 1e-6), `${kept.toFixed(4)} kept, ${fresh.toFixed(4)} afresh (0.2: ${was.toFixed(4)})`);
}

// ---------------------------------------------------------------- edits after the fact
type Run = { ok: boolean; errs: string[]; vols: Record<string, number>; unsound: string[]; ms: number; crash?: string };
async function run(P: Params, change?: (fs: Feature[]) => Feature[]): Promise<Run> {
  const t = Date.now();
  try {
    const { fs } = await build(P, refs);
    const list = change ? change(structuredClone(fs)) : fs;
    const r: any = await rebuild(structuredClone(list));
    // (Measured afresh: the measure's kept face sums can be another size's - see the check on it above.)
    forgetFaceSums();
    const vols: Record<string, number> = {};
    const unsound: string[] = [];
    for (const [id, b] of bodies()) {
      vols[id] = volume(b as Shape3D);
      if (!health(b as Shape3D).healthy) unsound.push(id);
    }
    const errs = r.errors.map((e: any) => `${e.featureId}: ${e.message}`);
    return { ok: !errs.length && !unsound.length, errs, vols, unsound, ms: Date.now() - t };
  } catch (e: any) {
    return { ok: false, errs: [], vols: {}, unsound: [], ms: Date.now() - t, crash: String(e?.stack ?? e).slice(0, 300) };
  }
}
const sameAs = (a: Record<string, number>, b: Record<string, number>, tol = 1e-6) =>
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => k in b && Math.abs(a[k] - b[k]) <= tol * Math.max(1, Math.abs(b[k])));
/** Refused in plain words, or sound: never a crash, a raw message, an unsound body, or a long wait. */
const sane = (x: Run) => !x.crash && !x.unsound.length && x.errs.every((e) => !bad(e) && e.length > 10) && x.ms < 30000;
const says = (x: Run) => (x.crash ? `CRASH ${x.crash}` : `${x.errs.join(" | ")}${x.unsound.length ? ` UNSOUND ${x.unsound}` : ""} ${(x.ms / 1000).toFixed(1)} s`);
const E0 = (await build(P0, refs)).exp;
const want = (exp: Record<string, number>, id: string) => (exp[id] ?? exp.Lid) - (E0[id] ?? E0.Lid);

// One size at a time: the model rebuilt, every step still there, and each body changed by what the sums say.
const singles: [keyof Params, number][] = [
  ["W", 100], ["D", 70], ["H", 40], ["T", 3], ["R", 8], ["R", 3], ["IN", 12], ["BD", 7], ["BHo", 2], ["BHD", 6], ["RT", 3], ["RH", 5],
  ["VN", 2], ["VN", 6], ["VS", 6], ["LW", 1.5], ["C", 0.3], ["TL", 15], ["TW", 30], ["THD", 5], ["TR", 1], ["GR", 5], ["GL", 12], ["PITCH", 1.5],
  ["LZ", 35], ["LH", 10], ["CH", 1], ["KR", 9], ["KA", 7], ["DZ", 2], ["GZ", 18],
];
// The thread's share is not worked out by hand: sizes that change it are checked on the other bodies only.
const threadSizes = new Set<keyof Params>(["GR", "GL", "PITCH", "GZ"]);
for (const [k, v] of singles) {
  const P = { ...P0, [k]: v };
  const x = await run(P);
  const { exp } = await build(P, refs);
  const off = ["Base", "Lid", "LidCopy:Lid:0", "Foot", "Cap"].filter((id) => !(threadSizes.has(k) && id === "Base")).filter((id) => {
    const got = (x.vols[id] ?? 0) - V0[id];
    return !near(got, want(exp, id), 1e-3 + Math.abs(want(exp, id)) * 1e-6);
  }).map((id) => `${id} changed ${((x.vols[id] ?? 0) - V0[id]).toFixed(4)} want ${want(exp, id).toFixed(4)}`);
  check(`edit ${k} ${P0[k]} -> ${v}: no errors, sound, each body changed as worked out`, x.ok && !off.length, `${says(x)} ${off.join("; ")}`);
}
const again = await run(P0);
check("every size back as it was: every body's volume exactly as before", again.ok && sameAs(again.vols, V0, 1e-9), says(again));

// Several at once.
for (const combo of [{ W: 100, D: 70, T: 3 }, { R: 8, T: 3, LH: 12 }, { W: 120, VN: 6, IN: 15, KR: 10 }, { H: 50, DZ: 2, TT: 4 }] as Partial<Params>[]) {
  const P = { ...P0, ...combo };
  const x = await run(P);
  const { exp } = await build(P, refs);
  const off = ["Base", "Lid", "Foot", "Cap"].filter((id) => !near((x.vols[id] ?? 0) - V0[id], want(exp, id), 1e-3)).map((id) => `${id} ${((x.vols[id] ?? 0) - V0[id]).toFixed(3)} want ${want(exp, id).toFixed(3)}`);
  check(`edit together ${JSON.stringify(combo)}: no errors, sound, volumes as worked out`, x.ok && !off.length, `${says(x)} ${off.join("; ")}`);
}

// Sizes at their ends: refused in words, or a sound model.
const ends: (keyof Params)[] = ["W", "T", "R", "H", "BD", "BHD", "VN", "LW", "C", "CH", "KR", "PITCH", "DZ", "TR", "LH", "RT"];
for (const k of ends) {
  for (const v of [0, 0.01, -1, 1000]) {
    const x = await run({ ...P0, [k]: v });
    check(`${k} set to ${v}: refused in words, or sound`, sane(x), says(x));
  }
}

// Steps taken out, switched off, and moved.
const without = (id: string) => (fs: Feature[]) => fs.filter((f) => f.id !== id);
const off = (id: string) => (fs: Feature[]) => fs.map((f) => (f.id === id ? ({ ...f, suppressed: true } as Feature) : f));
for (const [what, change] of [
  ["the base's shell deleted (the rim, floor and wall it made are gone)", without("BaseShell")],
  ["the first post pattern deleted (the second names it)", without("Kx")],
  ["the lid's corner rounds deleted", without("LidCorners")],
  ["the tab deleted (its hole and mirror name it)", without("Tab")],
  ["the knob's join switched off", off("KnobOn")],
  ["the groove switched off", off("Groove")],
  ["the base's bottom move switched off", off("Drop")],
] as [string, (fs: Feature[]) => Feature[]][]) {
  const x = await run(P0, change);
  check(`${what}: refused in words, or sound`, sane(x), says(x));
}
{
  const x = await run(P0, off("GlandThread"));
  check("the thread switched off: the base as it was before the thread, the lid untouched", x.ok && near(x.vols.Base, V0.Base + threadTook, 1e-4) && near(x.vols.Lid, V0.Lid, 1e-9), `${x.vols.Base} want ${V0.Base + threadTook} ${says(x)}`);
}
{
  // The rib moved before the posts: the same model.
  const x = await run(P0, (fs) => {
    const out = fs.filter((f) => f.id !== "sRib" && f.id !== "Rib");
    const i = out.findIndex((f) => f.id === "K1");
    out.splice(i, 0, ...fs.filter((f) => f.id === "sRib" || f.id === "Rib"));
    return out;
  });
  check("steps put in another order (the rib before the posts): sound, the same volumes", x.ok && sameAs(x.vols, V0, 1e-6), says(x));
}

// ---------------------------------------------------------------- out and back in
{
  const bytesOf = async (b: Blob) => new Uint8Array(await b.arrayBuffer());
  await rebuild(structuredClone(FS));
  const step = new TextDecoder().decode(await bytesOf(await withFreshKernel(async () => { restarts++; setOC(await (opencascade as unknown as () => Promise<any>)()); }, () => exportBodies(FS, "step"))));
  const inStep: Feature = { id: "In", name: "Imported", type: "import", format: "step", fileName: "enclosure.step", data: Buffer.from(step, "utf8").toString("base64"), apart: true } as Feature;
  const r: any = await rebuild([inStep]);
  const got = [...bodies().values()].map((b) => volume(b as Shape3D)).sort((a, b) => a - b);
  const all = Object.values(V0).sort((a, b) => a - b);
  check("STEP out and back in: every body, the same volumes", !r.errors.length && got.length === all.length && got.every((v, i) => near(v, all[i], 1e-6 * all[i] + 1e-6)), `${got.map((v) => v.toFixed(3))} vs ${all.map((v) => v.toFixed(3))} ${r.errors.map((e: any) => e.message)}`);
  check("  and every one sound", [...bodies().values()].every((b) => health(b as Shape3D).healthy));
  const stl = await bytesOf(await withFreshKernel(async () => { restarts++; setOC(await (opencascade as unknown as () => Promise<any>)()); }, () => exportBodies(FS, "stl")));
  const inS: Feature = { id: "S", name: "Imported", type: "import", format: "stl", fileName: "enclosure.stl", data: Buffer.from(stl).toString("base64"), apart: true } as Feature;
  const rs: any = await rebuild([inS]);
  const gs = [...bodies().values()].map((b) => volume(b as Shape3D)).sort((a, b) => a - b);
  // (A mesh of flat facets inside a round body holds a little less: within 0.2 %.)
  // (An STL is one mesh: it comes back as one body, all of them together.)
  const total = all.reduce((a, v) => a + v, 0), gt = gs.reduce((a, v) => a + v, 0);
  check("STL out and back in: all of it, within 0.2 % of the volume", !rs.errors.length && gt <= total + 1e-3 && gt > total * 0.998, `${gt.toFixed(3)} of ${total.toFixed(3)} ${rs.errors.map((e: any) => e.message)}`);
}

// ---------------------------------------------------------------- random edits
{
  let seed = 20261129;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648), seed / 2147483648);
  const keys = Object.keys(P0) as (keyof Params)[];
  let P = { ...P0 };
  const found: string[] = [];
  for (let i = 0; i < 50; i++) {
    if (i % 10 === 0) P = { ...P0 };
    const k = keys[Math.floor(rnd() * keys.length)];
    const u = rnd();
    const v = u < 0.08 ? 0 : u < 0.14 ? -P0[k] : u < 0.2 ? P0[k] * 10 : +(P0[k] * (0.5 + rnd())).toFixed(3);
    P = { ...P, [k]: k === "VN" ? Math.round(v) : v };
    const x = await run(P);
    if (!sane(x)) found.push(`#${i} ${JSON.stringify(Object.fromEntries(keys.filter((q) => P[q] !== P0[q]).map((q) => [q, P[q]])))}: ${says(x)}`);
  }
  for (const f of found) console.log("   fuzz:", f);
  check("50 random edits: none crashes, leaves a broken body, says something raw, or takes over 30 s", !found.length, `${found.length} found`);
}


console.log(`the engine was loaded afresh ${restarts} times`);
done();
}
