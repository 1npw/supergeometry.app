// Run: npx tsx tests/enclosurestress.test.ts
// The enclosure tools pushed to their edges: trays that are round, L-shaped, with two openings, tilted, made bigger
// after the tool was put on; sizes of nothing, of too much, and below nothing; the tools mirrored and patterned.
import { regenerate } from "../src/kernel/engine";
import type { Feature, Vec3 } from "../src/doc/types";
import { after, block, check, circle, done, extrude, health, line, near, poly, rect, sketch, volume, XY } from "./kit";

const PI = Math.PI;
const faceRef = (body: string, f: any) => ({ body, center: f.center, normal: f.normal, area: f.area, step: f.step, curve: f.curve });
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const flat = (r: any, n: Vec3) => r.bodies[0].faces.filter((f: any) => f.type === "PLANE" && dot(f.normal, n) > 0.999);
const sound = (s: any) => !!s && health(s).healthy && health(s).solids === 1;
const box = (s: any) => s.boundingBox.bounds as [Vec3, Vec3];
async function faceOf(fs: Feature[], n: Vec3, pick: (f: any) => boolean, body = "B") {
  const r: any = await regenerate(fs);
  const f = flat(r, n).find(pick);
  return f ? faceRef(body, f) : undefined;
}
const lip = (face: any, more: Record<string, unknown> = {}): Feature => ({ id: "L", name: "L", type: "lip", faces: [face], kind: "lip", side: "inside", width: 1, height: 1.5, clearance: 0.2, ...more }) as Feature;
const boss = (face: any, at: Vec3, more: Record<string, unknown> = {}): Feature =>
  ({ id: "K", name: "K", type: "boss", face, at, size: "M3", fit: "screw", diameter: 6, height: 10, hole: 2.5, holeDepth: 8, ribs: 0, ribThickness: 1.2, ribReach: 5, ...more }) as Feature;
const snap = (face: any, at: Vec3, more: Record<string, unknown> = {}): Feature =>
  ({ id: "S", name: "S", type: "snap", face, at, kind: "hook", length: 8, width: 5, thickness: 1.6, overhang: 1.2, hookHeight: 2, angle: 0, clearance: 0.2, ...more }) as Feature;
const rib = (sk: string, ids: string[], more: Record<string, unknown> = {}): Feature =>
  ({ id: "R", name: "R", type: "rib", path: { kind: "sketch", sketch: sk, entities: ids }, thickness: 2, height: 8, extend: true, ...more }) as Feature;
const rep = (steps: string[], op: Record<string, unknown>, id = "M"): Feature => ({ id, name: id, type: "transform", bodies: ["B"], copy: true, steps, op }) as Feature;
/** Refused in words, or made a sound solid - never a crash, never a broken body. */
const sane = (a: any) => (!!a.err && a.err.length > 3 && !/undefined|NaN|null|\[object/.test(a.err)) || (!a.err && sound(a.body));

// ---------------------------------------------------------------- the trays
const rectTray: Feature[] = [...block("B", 60, 40, 20), sketch("hs", XY(20), [rect("hr", 2, 2, 58, 38)]), extrude("H", "hs", -18, "cut", { target: "B" })];
// extrude by id needs the entities for its profile: build the hollow with them.
rectTray[3] = extrude("H", rectTray[2], -18, "cut", { target: "B" });
const VR = 60 * 40 * 20 - 56 * 36 * 18;

const roundS = sketch("cs", XY(), [circle("cc", 0, 0, 20)]);
const roundH = sketch("ch", XY(15), [circle("chc", 0, 0, 18)]);
const roundTray: Feature[] = [roundS, extrude("B", roundS, 15), roundH, extrude("H", roundH, -13, "cut", { target: "B" })];
const VC = PI * 400 * 15 - PI * 324 * 13;

const lS = sketch("ls", XY(20), [poly("lp", [[2, 2], [58, 2], [58, 20], [30, 20], [30, 38], [2, 38]])]);
const lTray: Feature[] = [...block("B", 60, 40, 20), lS, extrude("H", lS, -18, "cut", { target: "B" })];
const VL = 48000 - 1512 * 18;

const twoS = sketch("ts", XY(20), [rect("t1", 2, 2, 28, 38), rect("t2", 32, 2, 58, 38)]);
const twoTray: Feature[] = [...block("B", 60, 40, 20), twoS, extrude("H", twoS, -18, "cut", { target: "B" })];
const VT = 48000 - 2 * 26 * 36 * 18;

{
  const t = await after(rectTray, "B");
  check("the plain tray", !t.err && near(volume(t.body), VR, 1e-6), `${volume(t.body)} ${t.errors}`);
  const c = await after(roundTray, "B");
  check("the round tray", !c.err && near(volume(c.body), VC, 1e-4), `${volume(c.body)} ${c.errors}`);
  const l = await after(lTray, "B");
  check("the L tray", !l.err && near(volume(l.body), VL, 1e-6), `${volume(l.body)} ${l.errors}`);
  const w = await after(twoTray, "B");
  check("the tray with two openings", !w.err && near(volume(w.body), VT, 1e-6), `${volume(w.body)} ${w.errors}`);
}

// ---------------------------------------------------------------- lip: shapes other than a box
{
  const rim = await faceOf(roundTray, [0, 0, 1], (f) => near(f.center[2], 15, 1e-6));
  check("the round tray's rim found", !!rim, rim);
  const a = await after([...roundTray, lip(rim)], "B");
  check("lip inside a round rim: a ring 18 to 19, 1.5 tall", !a.err && near(volume(a.body), VC + PI * (361 - 324) * 1.5, 1e-4) && sound(a.body), `${volume(a.body) - VC} ${PI * 37 * 1.5} ${a.errors}`);
  const b = await after([...roundTray, lip(rim, { side: "outside" })], "B");
  check("lip outside a round rim: a ring 19 to 20", !b.err && near(volume(b.body), VC + PI * (400 - 361) * 1.5, 1e-4) && sound(b.body), `${volume(b.body) - VC} ${PI * 39 * 1.5} ${b.errors}`);
  const c = await after([...roundTray, lip(rim, { kind: "groove" })], "B");
  check("groove inside a round rim: 18 to 19.2, 1.7 deep", !c.err && near(volume(c.body), VC - PI * (19.2 ** 2 - 324) * 1.7, 1e-4) && sound(c.body), `${VC - volume(c.body)} ${PI * (19.2 ** 2 - 324) * 1.7} ${c.errors}`);
  const d = await after([...roundTray, lip(rim, { kind: "groove", side: "outside" })], "B");
  check("groove outside a round rim: 18.8 to 20", !d.err && near(volume(d.body), VC - PI * (400 - 18.8 ** 2) * 1.7, 1e-4) && sound(d.body), `${VC - volume(d.body)} ${PI * (400 - 18.8 ** 2) * 1.7} ${d.errors}`);
}
{
  const rim = await faceOf(lTray, [0, 0, 1], (f) => near(f.center[2], 20, 1e-6));
  const a = await after([...lTray, lip(rim)], "B");
  // A band 1 wide round an L-shaped opening, its corners square: (perimeter + 4 x 1) x 1, the same as round a box.
  check("lip inside an L-shaped opening (one corner turned in): band of 188, 1.5 tall", !a.err && near(volume(a.body), VL + 188 * 1.5, 1e-5) && sound(a.body), `${volume(a.body) - VL} ${a.errors}`);
  const g = await after([...lTray, lip(rim, { kind: "groove" })], "B");
  check("... its groove: 1.2 out from the L, 1.7 deep", !g.err && near(volume(g.body), VL - (184 * 1.2 + 4 * 1.44) * 1.7, 1e-5) && sound(g.body), `${VL - volume(g.body)} ${(184 * 1.2 + 4 * 1.44) * 1.7} ${g.errors}`);
  const o = await after([...lTray, lip(rim, { side: "outside" })], "B");
  check("lip outside the L tray: round its box outline", !o.err && near(volume(o.body), VL + (2400 - 58 * 38) * 1.5, 1e-5) && sound(o.body), `${volume(o.body) - VL} ${o.errors}`);
}
{
  const rim = await faceOf(twoTray, [0, 0, 1], (f) => near(f.center[2], 20, 1e-6));
  const a = await after([...twoTray, lip(rim)], "B");
  check("lip inside a rim round two openings: a band round each", !a.err && near(volume(a.body), VT + 2 * (28 * 38 - 26 * 36) * 1.5, 1e-5) && sound(a.body), `${volume(a.body) - VT} ${a.errors}`);
  const b = await after([...twoTray, lip(rim, { side: "outside" })], "B");
  check("lip outside it: round the outline only, not between the openings", !b.err && near(volume(b.body), VT + (2400 - 58 * 38) * 1.5, 1e-5) && sound(b.body), `${volume(b.body) - VT} ${b.errors}`);
  const c = await after([...twoTray, lip(rim, { kind: "groove" })], "B");
  // The wall between the openings is 4: each groove takes 1.2 of it.
  check("groove inside it: one round each opening, 1.6 of the middle wall left", !c.err && near(volume(c.body), VT - 2 * (28.4 * 38.4 - 26 * 36) * 1.7, 1e-5) && sound(c.body), `${VT - volume(c.body)} ${a.errors}`);
}
{
  // The tray made bigger after the lip was put on: the lip follows the rim.
  const rim = await faceOf(rectTray, [0, 0, 1], (f) => near(f.center[2], 20, 1e-6));
  const hs2 = sketch("hs", XY(20), [rect("hr", 2, 2, 78, 38)]);
  const big: Feature[] = [...block("B", 80, 40, 20), hs2, extrude("H", hs2, -18, "cut", { target: "B" })];
  const VB = 80 * 40 * 20 - 76 * 36 * 18;
  const a = await after([...big, lip(rim)], "B");
  check("the tray made 20 longer after the lip was put on: the lip runs round the new rim", !a.err && near(volume(a.body), VB + (78 * 38 - 76 * 36) * 1.5, 1e-5) && sound(a.body), `${volume(a.body) - VB} ${(78 * 38 - 76 * 36) * 1.5} ${a.errors}`);
  const hs3 = sketch("hs", XY(20), [rect("hr", 3, 3, 57, 37)]);
  const thick: Feature[] = [...block("B", 60, 40, 20), hs3, extrude("H", hs3, -18, "cut", { target: "B" })];
  const VK = 48000 - 54 * 34 * 18;
  const b = await after([...thick, lip(rim, { side: "outside" })], "B");
  check("the walls made 3 thick afterwards: an outside lip stays 1 wide on the outline", !b.err && near(volume(b.body), VK + (2400 - 58 * 38) * 1.5, 1e-5) && sound(b.body), `${volume(b.body) - VK} ${b.errors}`);
}
{
  // A tilted tray: the whole thing turned 30 degrees round X before the lip goes on.
  const turn: Feature = { id: "T", name: "T", type: "transform", bodies: ["B"], copy: false, op: { kind: "move", translate: [0, 0, 0], rotate: { origin: [0, 0, 0], axis: [1, 0, 0], angle: 30 } } } as Feature;
  const n: Vec3 = [0, -Math.sin(PI / 6), Math.cos(PI / 6)];
  const r: any = await regenerate([...rectTray, turn]);
  const tops = flat(r, n);
  const rim = tops.length ? faceRef("B", tops.reduce((p: any, q: any) => (dot(q.center, n) > dot(p.center, n) ? q : p))) : undefined;
  const a = await after([...rectTray, turn, lip(rim)], "B");
  check("a tray tilted 30 degrees: a lip on its rim as on the flat one", !!rim && !a.err && near(volume(a.body), VR + (58 * 38 - 56 * 36) * 1.5, 1e-4) && sound(a.body), `${volume(a.body) - VR} ${a.errors}`);
  const floor = faceRef("B", tops.reduce((p: any, q: any) => (dot(q.center, n) < dot(p.center, n) ? q : p)));
  const fc = floor.center;
  const k = await after([...rectTray, turn, boss(floor, fc, { hole: 0 })], "B");
  check("... a boss on its tilted floor: the whole post", !k.err && near(volume(k.body), VR + PI * 9 * 10, 1e-4) && sound(k.body), `${volume(k.body) - VR} ${k.errors}`);
  const s = await after([...rectTray, turn, snap(floor, fc, { angle: 45 })], "B");
  check("... a hook on it turned 45: one sound solid", !s.err && volume(s.body) > VR + 50 && sound(s.body), `${volume(s.body) - VR} ${s.errors}`);
}
{
  // Sizes at and past their ends.
  const rim = await faceOf(rectTray, [0, 0, 1], (f) => near(f.center[2], 20, 1e-6));
  for (const [what, more] of [
    ["width 0", { width: 0 }],
    ["width below 0", { width: -1 }],
    ["height 0", { height: 0 }],
    ["height below 0", { height: -2 }],
    ["clearance below 0 (groove)", { kind: "groove", clearance: -0.5 }],
    ["a groove as deep as the tray", { kind: "groove", height: 25 }],
    ["a groove wider than the wall with its clearance", { kind: "groove", width: 1.9, clearance: 0.2 }],
    ["width not a number", { width: NaN }],
  ] as [string, Record<string, unknown>][]) {
    const a = await after([...rectTray, lip(rim, more)], "B");
    check(`lip, ${what}: refused in words, or a sound solid`, sane(a), `${a.err} ${volume(a.body) - VR}`);
  }
  const tall = await after([...rectTray, lip(rim, { height: 200 })], "B");
  check("lip 200 tall: as asked", !tall.err && near(volume(tall.body), VR + (58 * 38 - 56 * 36) * 200, 1e-3) && sound(tall.body), `${volume(tall.body) - VR} ${tall.errors}`);
  const thin = await after([...rectTray, lip(rim, { width: 0.01 })], "B");
  check("lip 0.01 wide: as asked", !thin.err && near(volume(thin.body), VR + (56.02 * 36.02 - 56 * 36) * 1.5, 1e-5) && sound(thin.body), `${volume(thin.body) - VR} ${thin.errors}`);
}

// ---------------------------------------------------------------- boss at its limits
{
  const r0: any = await regenerate(rectTray);
  const floor = faceRef("B", flat(r0, [0, 0, 1]).find((f: any) => near(f.center[2], 2, 1e-6)));
  const rim = faceRef("B", flat(r0, [0, 0, 1]).find((f: any) => near(f.center[2], 20, 1e-6)));
  const POST = PI * 9 * 10;
  const deep = await after([...rectTray, boss(floor, [30, 20, 2], { holeDepth: 14 })], "B");
  // Its hole 14 deep from the top of a 10 post goes 4 below the floor - through the 2 of floor and out.
  check("boss hole deeper than the post and floor: refused in words, or a hole right through", sane(deep), `${deep.err} ${volume(deep.body) - VR}`);
  if (!deep.err) check("... and then the volume is the post less a hole 12 long", near(volume(deep.body), VR + POST - PI * 1.5625 * 12, 1e-4), `${volume(deep.body) - VR} ${POST - PI * 1.5625 * 12}`);
  const eq = await after([...rectTray, boss(floor, [30, 20, 2], { holeDepth: 10 })], "B");
  check("boss hole exactly as deep as the post: to the floor", !eq.err && near(volume(eq.body), VR + POST - PI * 1.5625 * 10, 1e-4) && sound(eq.body), `${volume(eq.body) - VR} ${eq.errors}`);
  const one = await after([...rectTray, boss(floor, [30, 20, 2], { ribs: 1 })], "B");
  check("boss with one rib: a sound solid", !one.err && sound(one.body) && volume(one.body) > VR + POST - PI * 1.5625 * 8 + 5, `${one.err}`);
  const many = await after([...rectTray, boss(floor, [30, 20, 2], { ribs: 60 })], "B");
  check("boss with 60 ribs (they overlap at its foot): refused in words, or a sound solid", sane(many), many.err);
  const reach0 = await after([...rectTray, boss(floor, [30, 20, 2], { ribs: 4, ribReach: 0 })], "B");
  check("ribs reaching 0: refused in words, or a sound solid", sane(reach0), reach0.err);
  const thickRib = await after([...rectTray, boss(floor, [30, 20, 2], { ribs: 4, ribThickness: 8 })], "B");
  check("ribs thicker than the post: refused in words, or a sound solid", sane(thickRib), thickRib.err);
  for (const [what, more] of [
    ["height 0", { height: 0 }],
    ["height below 0", { height: -5 }],
    ["diameter 0", { diameter: 0, hole: 0 }],
    ["hole as wide as the post", { hole: 6 }],
    ["hole depth below 0", { holeDepth: -3 }],
    ["ribs below 0", { ribs: -2 }],
    ["ribs not whole", { ribs: 2.5 }],
  ] as [string, Record<string, unknown>][]) {
    const a = await after([...rectTray, boss(floor, [30, 20, 2], more)], "B");
    check(`boss, ${what}: refused in words, or a sound solid`, sane(a), `${a.err} ${volume(a.body) - VR}`);
  }
  const onRim = await after([...rectTray, boss(rim, [1, 20, 20], { hole: 0 })], "B");
  check("a boss 6 across on a rim 2 wide (it hangs over both sides): refused in words, or a whole post", sane(onRim) && (!!onRim.err || near(volume(onRim.body), VR + POST, 1e-4)), `${onRim.err} ${volume(onRim.body) - VR}`);
  const tooTall = await after([...rectTray, boss(floor, [30, 20, 2], { height: 30, hole: 0 })], "B");
  check("a boss taller than the tray: stands out of it, whole", !tooTall.err && near(volume(tooTall.body), VR + PI * 9 * 30, 1e-4) && sound(tooTall.body), `${volume(tooTall.body) - VR} ${tooTall.errors}`);
  const inWall = await after([...rectTray, boss(floor, [3, 20, 2], { hole: 0 })], "B");
  check("a boss against the wall (half in it): only the part in the room is new", !inWall.err && sound(inWall.body) && volume(inWall.body) < VR + POST && volume(inWall.body) > VR + POST * 0.5, `${volume(inWall.body) - VR} ${inWall.errors}`);
}
{
  // A boss on a round face: refused, in words.
  const r: any = await regenerate(roundTray);
  const side = r.bodies[0].faces.find((f: any) => f.round && !f.round.hole);
  const a = await after([...roundTray, boss(faceRef("B", side), side.center)], "B");
  check("a boss on a round face: refused in words, or a sound solid", sane(a), a.err);
}

// ---------------------------------------------------------------- snap fit at its limits
{
  const r0: any = await regenerate(rectTray);
  const floor = faceRef("B", flat(r0, [0, 0, 1]).find((f: any) => near(f.center[2], 2, 1e-6)));
  const wall = faceRef("B", flat(r0, [1, 0, 0]).find((f: any) => near(f.center[0], 2, 1e-6)));
  for (const [what, more] of [
    ["length 0", { length: 0 }],
    ["thickness 0", { thickness: 0 }],
    ["width 0", { width: 0 }],
    ["overhang 0", { overhang: 0 }],
    ["hook height 0", { hookHeight: 0 }],
    ["length below 0", { length: -8 }],
    ["overhang below 0", { overhang: -1 }],
  ] as [string, Record<string, unknown>][]) {
    const a = await after([...rectTray, snap(floor, [30, 20, 2], more)], "B");
    check(`hook, ${what}: refused in words, or a sound solid`, sane(a), `${a.err} ${volume(a.body) - VR}`);
  }
  const deep = await after([...rectTray, snap(wall, [2, 20, 12], { kind: "slot", overhang: 3 })], "B");
  // Its depth, 3.2, is more than the wall's 2: it comes out through the wall.
  check("a slot deeper than the wall: through it, the hole the size of the slot", !deep.err && near(volume(deep.body), VR - 5.4 * 2.4 * 2, 1e-5) && sound(deep.body), `${VR - volume(deep.body)} ${deep.errors}`);
  const tall = await after([...rectTray, snap(wall, [2, 20, 12], { kind: "slot", width: 60 })], "B");
  check("a slot wider than the wall is long: refused in words, or a sound solid", sane(tall), `${tall.err} ${VR - volume(tall.body)}`);
  const edge = await after([...rectTray, snap(wall, [2, 20, 19.5], { kind: "slot", through: true })], "B");
  check("a slot at the very top of the wall (it opens into the rim): a sound solid", sane(edge), `${edge.err} ${VR - volume(edge.body)}`);
  const turned = await after([...rectTray, snap(floor, [30, 20, 2], { angle: 37 })], "B");
  const straight = await after([...rectTray, snap(floor, [30, 20, 2])], "B");
  check("a hook turned 37 degrees: the same volume as straight", !turned.err && near(volume(turned.body), volume(straight.body), 1e-5) && sound(turned.body), `${volume(turned.body) - volume(straight.body)} ${turned.errors}`);
  const long = await after([...rectTray, snap(floor, [30, 20, 2], { length: 40 })], "B");
  check("a hook taller than the tray: sticks out of it, whole", !long.err && sound(long.body) && near(box(long.body)[1][2], 2 + 40 + 2, 1e-6), `${long.body && box(long.body)[1]} ${long.errors}`);
}

// ---------------------------------------------------------------- rib at its limits
{
  const loop = sketch("rs", XY(2), [rect("q", 20, 15, 40, 25)]);
  const a = await after([...rectTray, loop, rib("rs", ["q"])], "B");
  check("a rib round a closed outline: a square ring of wall 2 thick, 8 tall", !a.err && near(volume(a.body), VR + (22 * 12 - 18 * 8) * 8, 1e-5) && sound(a.body), `${volume(a.body) - VR} ${(22 * 12 - 18 * 8) * 8} ${a.errors}`);
  const plus = sketch("rs", XY(2), [line("h", [10, 20], [50, 20]), line("v", [30, 8], [30, 32])]);
  const b = await after([...rectTray, plus, rib("rs", ["h", "v"])], "B");
  check("two crossing lines: a cross of walls run on to all four walls", !b.err && near(volume(b.body), VR + (56 * 2 + 36 * 2 - 4) * 8, 1e-5) && sound(b.body), `${volume(b.body) - VR} ${(56 * 2 + 36 * 2 - 4) * 8} ${b.errors}`);
  const arc = sketch("rs", XY(2), [{ id: "ar", kind: "arc", a: [20, 10], m: [30, 20], b: [40, 10] } as any]);
  const c = await after([...rectTray, arc, rib("rs", ["ar"], { extend: false })], "B");
  // A half circle of radius 10, 2 thick: (pi x 10) x 2 x 8 (a band round its middle).
  check("a rib along an arc: a curved wall, pi x 10 long", !c.err && near(volume(c.body), VR + PI * 10 * 2 * 8, 1e-3) && sound(c.body), `${volume(c.body) - VR} ${PI * 160} ${c.errors}`);
  const d = await after([...rectTray, arc, rib("rs", ["ar"], { extend: true })], "B");
  check("... run on: an arc's ends are not run on (only straight ends are), the same wall", !d.err && sound(d.body) && near(volume(d.body), volume(c.body), 1e-6), `${volume(d.body) - volume(c.body)} ${d.errors}`);
  const bend = sketch("rs", XY(2), [poly("bp", [[20, 10], [30, 20], [40, 10]], false)]);
  const bb = await after([...rectTray, bend, rib("rs", ["bp"], { extend: false })], "B");
  // Two lines at a right angle, each 10 x sqrt 2 long along its middle: its outer corner is rounded
  // (a quarter circle of 1), the two strips lap by 1 x 1 on the inside, its ends square.
  const L2 = 10 * Math.SQRT2;
  check("a path with a corner, not run on: square ends, a round outer corner", !bb.err && sound(bb.body) && near(volume(bb.body), VR + (4 * L2 - 1 + PI / 4) * 8, 1e-3), `${volume(bb.body) - VR} ${(4 * L2 - 1 + PI / 4) * 8} ${bb.errors}`);
  const along = sketch("rs", XY(2), [line("w", [2, 5], [2, 35])]);
  const e = await after([...rectTray, along, rib("rs", ["w"], { extend: false })], "B");
  check("a rib against the wall (half of it in the wall): a sound solid, half its volume new", !e.err && near(volume(e.body), VR + 1 * 30 * 8, 1e-5) && sound(e.body), `${volume(e.body) - VR} ${e.errors}`);
  const fat = await after([...rectTray, sketch("rs", XY(2), [line("l", [30, 10], [30, 30])]), rib("rs", ["l"], { thickness: 70 })], "B");
  check("a rib 70 thick in a room 56 wide: refused in words, or a sound solid", sane(fat), `${fat.err} ${volume(fat.body) - VR}`);
  for (const [what, more] of [
    ["thickness 0", { thickness: 0 }],
    ["height 0", { height: 0 }],
    ["height below 0", { height: -4 }],
  ] as [string, Record<string, unknown>][]) {
    const f = await after([...rectTray, sketch("rs", XY(2), [line("l", [30, 10], [30, 30])]), rib("rs", ["l"], more)], "B");
    check(`rib, ${what}: refused in words, or a sound solid`, sane(f), `${f.err} ${volume(f.body) - VR}`);
  }
  const gone = await after([...rectTray, sketch("rs", XY(2), [line("l", [30, 10], [30, 30])]), rib("rs", ["nope"])], "B");
  check("a rib whose line was rubbed out: refused in words", !!gone.err && sane(gone), gone.err);
  const tilted = sketch("rs", { origin: [0, 0, 2], xDir: [1, 0, 0], normal: [0, -0.2, 1] }, [line("l", [30, 10], [30, 30])]);
  const g = await after([...rectTray, tilted, rib("rs", ["l"])], "B");
  check("lines on a sketch tilted off the floor: refused in words, or a sound solid", sane(g), `${g.err} ${volume(g.body) - VR}`);
  const twoBodies = await after([...rectTray, ...block("C", 10, 10, 10, [100, 0, 0]), sketch("rs", XY(2), [line("l", [30, 10], [30, 30]), line("m", [102, 5], [108, 5])]), rib("rs", ["l", "m"])], "B");
  check("lines over two bodies at once: refused in words, or both made", sane(twoBodies), twoBodies.err);
}

// ---------------------------------------------------------------- the tools repeated
{
  const r0: any = await regenerate(rectTray);
  const floor = faceRef("B", flat(r0, [0, 0, 1]).find((f: any) => near(f.center[2], 2, 1e-6)));
  const rim = faceRef("B", flat(r0, [0, 0, 1]).find((f: any) => near(f.center[2], 20, 1e-6)));
  const mid = { origin: [30, 0, 0] as Vec3, xDir: [0, 1, 0] as Vec3, normal: [1, 0, 0] as Vec3 };
  const one = await after([...rectTray, snap(floor, [15, 20, 2])], "B");
  const HOOK = volume(one.body) - VR;
  const m = await after([...rectTray, snap(floor, [15, 20, 2]), rep(["S"], { kind: "mirror", plane: mid })], "B");
  check("a hook mirrored: two hooks", !m.err && near(volume(m.body), VR + 2 * HOOK, 1e-5) && sound(m.body), `${volume(m.body) - VR} ${2 * HOOK} ${m.errors}`);
  const m2 = await after([...rectTray, snap(floor, [15, 20, 2], { angle: 90 }), rep(["S"], { kind: "mirror", plane: mid })], "B");
  check("... the hook turned afterwards: both turned, the same volume", !m2.err && near(volume(m2.body), VR + 2 * HOOK, 1e-5) && sound(m2.body), `${volume(m2.body) - VR} ${m2.errors}`);
  const sl = sketch("rs", XY(2), [line("l", [12, 2], [12, 38])]);
  const rr = await after([...rectTray, sl, rib("rs", ["l"]), rep(["R"], { kind: "linear", dir: [1, 0, 0], spacing: 9, count: 5 })], "B");
  check("a rib in a row of five: five walls across the tray", !rr.err && near(volume(rr.body), VR + 5 * 2 * 36 * 8, 1e-5) && sound(rr.body), `${volume(rr.body) - VR} ${rr.errors}`);
  const rc = await after([...rectTray, sketch("rs", XY(2), [line("l", [30, 20], [30, 30])]), rib("rs", ["l"], { extend: false }), rep(["R"], { kind: "circular", axis: { origin: [30, 20, 0], dir: [0, 0, 1] }, count: 6, angle: 360 })], "B");
  check("a rib turned six times round a point (a star of walls meeting there): a sound solid", !rc.err && sound(rc.body) && volume(rc.body) > VR + 6 * 10 * 2 * 8 * 0.8, `${volume(rc.body) - VR} ${rc.errors}`);
  const lm = await after([...rectTray, lip(rim), rep(["L"], { kind: "mirror", plane: mid })], "B");
  check("a lip mirrored onto itself: refused in words", sane(lm) && !!lm.err, `${lm.err} ${volume(lm.body) - VR}`);
  for (const [what, op] of [
    ["count 1", { kind: "linear", dir: [1, 0, 0], spacing: 10, count: 1 }],
    ["count 0", { kind: "linear", dir: [1, 0, 0], spacing: 10, count: 0 }],
    ["count below 0", { kind: "linear", dir: [1, 0, 0], spacing: 10, count: -3 }],
    ["spacing 0", { kind: "linear", dir: [1, 0, 0], spacing: 0, count: 3 }],
    ["a direction of nothing", { kind: "linear", dir: [0, 0, 0], spacing: 10, count: 3 }],
    ["spacing below 0", { kind: "linear", dir: [1, 0, 0], spacing: -10, count: 3 }],
    ["round 0 degrees", { kind: "circular", axis: { origin: [30, 20, 0], dir: [0, 0, 1] }, count: 4, angle: 0 }],
    ["round an axis of no direction", { kind: "circular", axis: { origin: [30, 20, 0], dir: [0, 0, 0] }, count: 4, angle: 360 }],
  ] as [string, Record<string, unknown>][]) {
    const a = await after([...rectTray, boss(floor, [10, 10, 2], { hole: 0 }), rep(["K"], op)], "B");
    check(`a boss patterned, ${what}: refused in words, or a sound solid`, sane(a), `${a.err} ${(volume(a.body) - VR) / (PI * 90)} posts`);
  }
  const neg = await after([...rectTray, boss(floor, [50, 10, 2], { hole: 0 }), rep(["K"], { kind: "linear", dir: [1, 0, 0], spacing: -10, count: 3 })], "B");
  check("a pattern with spacing below 0 goes the other way: three posts", !neg.err && near(volume(neg.body), VR + 3 * PI * 90, 1e-4), `${neg.err} ${(volume(neg.body) - VR) / (PI * 90)}`);
  const t0 = performance.now();
  const big = await after([...rectTray, boss(floor, [4, 4, 2], { hole: 0, diameter: 1, height: 3 }), rep(["K"], { kind: "linear", dir: [1, 0, 0], spacing: 1.5, count: 35 })], "B");
  const ms = performance.now() - t0;
  check("a small post in a row of 35: all there, in reasonable time", !big.err && near(volume(big.body), VR + 35 * PI * 0.25 * 3, 1e-4) && ms < 20000, `${big.err} ${ms.toFixed(0)} ms ${(volume(big.body) - VR) / (PI * 0.75)}`);
  const half = await after([...rectTray, boss(floor, [50, 20, 2], { hole: 0 }), rep(["K"], { kind: "linear", dir: [1, 0, 0], spacing: 10, count: 3 })], "B");
  check("a row of three running out through the wall: refused in words, or a sound solid", sane(half), `${half.err} ${(volume(half.body) - VR) / (PI * 90)}`);
}
done();
