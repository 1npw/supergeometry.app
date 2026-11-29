// Run: npx tsx tests/loftsweepstress.test.ts
// Loft, sweep and thread at their edges, each with an exact answer where there is one: lofts of squares that grow
// and shrink, of one shape to itself, of shapes with different numbers of corners, of shapes in one plane; sweeps
// along lines, arcs, whole circles, corners, tighter than the profile, scaled and twisted; threads on posts too
// short for one turn, left-handed, many-start; connect and wrap at sizes of nothing.
import { regenerate } from "../src/kernel/engine";
import type { Feature, PlaneDef, SketchEntity, Vec3 } from "../src/doc/types";
import { after, check, circle, done, extrude, health, line, near, poly, profile, rect, sketch, volume, XY } from "./kit";

const PI = Math.PI;
const sound = (s: any) => !!s && health(s).healthy && health(s).solids === 1;
const sane = (a: any) => (!!a.err && a.err.length > 3 && !/undefined|NaN|null|\[object/.test(a.err)) || (!a.err && sound(a.body));
const faceRef = (body: string, f: any) => ({ body, center: f.center, normal: f.normal, area: f.area, step: f.step, curve: f.curve });
const sq = (id: string, z: number, s: number, c = 0): Feature => sketch(id, XY(z), [rect(`${id}r`, c - s / 2, c - s / 2, c + s / 2, c + s / 2)]);
const sec = (sk: Feature) => profile(sk.id, (sk as any).entities);
const loft = (sks: Feature[], more: Record<string, unknown> = {}): Feature => ({ id: "L", name: "L", type: "loft", sections: sks.map(sec), ruled: true, mode: "new", ...more }) as Feature;
const frustum = (h: number, a: number, b: number) => (h * (a + Math.sqrt(a * b) + b)) / 3;
const t0 = performance.now();

// ---------------------------------------------------------------- loft
{
  const a = await after([sq("a", 0, 10), sq("b", 10, 20), loft([sq("a", 0, 10), sq("b", 10, 20)])], "L");
  check("a ruled loft from a 10 square to a 20 square 10 up: a frustum", !a.err && near(volume(a.body), frustum(10, 100, 400), 1e-6) && sound(a.body), `${volume(a.body)} ${a.errors}`);
  const s3 = [sq("a", 0, 10), sq("b", 10, 20), sq("c", 20, 10)];
  const b = await after([...s3, loft(s3)], "L");
  check("ruled through three squares, 10, 20, 10: two frustums", !b.err && near(volume(b.body), 2 * frustum(10, 100, 400), 1e-6) && sound(b.body), `${volume(b.body)} ${b.errors}`);
  const c = await after([...s3, loft(s3, { ruled: false })], "L");
  check("smooth through the same three: a sound solid, fuller than ruled", !c.err && sound(c.body) && volume(c.body) > volume(b.body), `${volume(c.body)} ${c.errors}`);
  const same = [sq("a", 0, 10), sq("b", 10, 10)];
  const d = await after([...same, loft(same)], "L");
  check("a square lofted to the same square: a box of 1000", !d.err && near(volume(d.body), 1000, 1e-6), `${volume(d.body)} ${d.errors}`);
  const flat = [sq("a", 0, 10), sq("b", 0, 20)];
  const e = await after([...flat, loft(flat)], "L");
  check("two shapes in one plane: refused in words", !!e.err && sane(e), e.err);
  const tri = sketch("t", XY(10), [poly("tp", [[-5, -5], [5, -5], [0, 5]])]);
  const f = await after([sq("a", 0, 10), tri, loft([sq("a", 0, 10), tri])], "L");
  check("a square to a triangle (4 corners to 3): a sound solid, or refused in words", sane(f), `${f.err} ${volume(f.body)}`);
  const circ = sketch("k", XY(10), [circle("kc", 0, 0, 5)]);
  const g = await after([sq("a", 0, 10), circ, loft([sq("a", 0, 10), circ], { ruled: false })], "L");
  check("a square to a circle: a sound solid between the box and the cylinder", !g.err && sound(g.body) && volume(g.body) < 1000 && volume(g.body) > PI * 250, `${volume(g.body)} ${g.errors}`);
  const turned = sketch("q", XY(10), [poly("qp", [[0, -7.0710678], [7.0710678, 0], [0, 7.0710678], [-7.0710678, 0]])]);
  const h = await after([sq("a", 0, 10), turned, loft([sq("a", 0, 10), turned])], "L");
  check("a square to the same square turned 45 degrees: a sound solid", !h.err && sound(h.body) && volume(h.body) > 900 && volume(h.body) <= 1000 + 1e-6, `${volume(h.body)} ${h.errors}`);
  const tiny = [sq("a", 0, 10), sq("b", 10, 1e-4)];
  const i = await after([...tiny, loft(tiny)], "L");
  check("to a square a ten-thousandth across (nearly a point): a pyramid, or refused in words", sane(i) && (!!i.err || near(volume(i.body), 1000 / 3, 0.01)), `${i.err} ${volume(i.body)}`);
  const one = await after([sq("a", 0, 10), loft([sq("a", 0, 10)])], "L");
  check("one shape alone: refused in words", !!one.err && sane(one), one.err);
  const ring = [sq("a", 0, 10, 30), sketch("b", { origin: [0, 0, 0], xDir: [0, 1, 0], normal: [1, 0, 0] } as PlaneDef, [rect("br", 25, -5, 35, 5)]), sketch("c", { origin: [0, 0, 0], xDir: [0, 1, 0], normal: [-1, 0, 0] } as PlaneDef, [rect("cr", -35, -5, -25, 5)])];
  const j = await after([...ring, loft(ring, { closed: true, ruled: false })], "L");
  check("a closed loft through three squares round an axis: a sound ring, or refused in words", sane(j), `${j.err} ${volume(j.body)}`);
  const hole = sketch("hh", XY(10), [rect("o", -10, -10, 10, 10), rect("i", -5, -5, 5, 5)]);
  const k = await after([sq("a", 0, 20), hole, { ...loft([sq("a", 0, 20)]), sections: [sec(sq("a", 0, 20)), profile("hh", (hole as any).entities, (rs) => rs.filter((r) => Math.abs(r.a) > 200))] } as Feature], "L");
  check("a solid square to a square with a hole in it: refused in words, or a sound solid", sane(k), `${k.err} ${volume(k.body)}`);
}

// ---------------------------------------------------------------- sweep
const disc = (r = 2): Feature => sketch("d", { origin: [0, 0, 0], xDir: [0, 1, 0], normal: [1, 0, 0] } as PlaneDef, [circle("dc", 0, 0, r)]);
const pathS = (es: SketchEntity[]): Feature => sketch("p", XY(), es);
const sweep = (path: Feature, ids: string[], more: Record<string, unknown> = {}, prof: Feature = disc()): Feature =>
  ({ id: "W", name: "W", type: "sweep", source: sec(prof), path: { kind: "sketch", sketch: path.id, entities: ids }, mode: "new", ...more }) as Feature;
{
  const straight = pathS([line("l", [0, 0], [50, 0])]);
  const a = await after([disc(), straight, sweep(straight, ["l"])], "W");
  check("a disc of 2 swept 50 along a line: a rod", !a.err && near(volume(a.body), PI * 4 * 50, 1e-5) && sound(a.body), `${volume(a.body)} ${a.errors}`);
  const quarter = pathS([{ id: "q", kind: "arc", a: [0, 0], m: [20 - 20 * Math.cos(PI / 4), 20 * Math.sin(PI / 4)], b: [20, 20] } as SketchEntity]);
  const b = await after([disc(), quarter, sweep(quarter, ["q"])], "W");
  check("along a quarter circle of 20: the disc times the path (Pappus)", !b.err && near(volume(b.body), PI * 4 * (PI * 10), 1e-3) && sound(b.body), `${volume(b.body)} ${PI * 4 * PI * 10} ${b.errors}`);
  const whole = pathS([circle("o", 20, 0, 20)]);
  const c = await after([disc(), whole, sweep(whole, ["o"])], "W");
  check("round a whole circle of 20: a torus, 2 pi^2 x 20 x 4", !c.err && near(volume(c.body), 2 * PI * PI * 20 * 4, 1e-2) && sound(c.body), `${volume(c.body)} ${2 * PI * PI * 80} ${c.errors}`);
  const tight = pathS([circle("o", 1.5, 0, 1.5)]);
  const d = await after([disc(), tight, sweep(tight, ["o"])], "W");
  check("round a circle tighter than the disc (1.5 round, 2 across): refused in words, or a sound solid", sane(d), `${d.err} ${volume(d.body)}`);
  const big = await after([disc(), straight, sweep(straight, ["l"], { scale: 2 })], "W");
  check("scaled to twice along the line: a cone's frustum 2 to 4", !big.err && near(volume(big.body), (PI * 50 * (4 + 8 + 16)) / 3, 1e-3) && sound(big.body), `${volume(big.body)} ${big.errors}`);
  const zero = await after([disc(), straight, sweep(straight, ["l"], { scale: 0 })], "W");
  check("scaled to 0: a cone, or refused in words", sane(zero) && (!!zero.err || near(volume(zero.body), (PI * 4 * 50) / 3, 0.5)), `${zero.err} ${volume(zero.body)}`);
  const neg = await after([disc(), straight, sweep(straight, ["l"], { scale: -1 })], "W");
  check("scaled below 0: refused in words", !!neg.err && sane(neg), `${neg.err} ${volume(neg.body)}`);
  const sqP = sketch("d", { origin: [0, 0, 0], xDir: [0, 1, 0], normal: [1, 0, 0] } as PlaneDef, [rect("dr", -5, -5, 5, 5)]);
  const tw = await after([sqP, straight, sweep(straight, ["l"], { twist: 90 }, sqP)], "W");
  check("a square twisted a quarter turn along the line: its volume unchanged", !tw.err && near(volume(tw.body), 100 * 50, 0.5) && sound(tw.body), `${volume(tw.body)} ${tw.errors}`);
  const tw2 = await after([sqP, straight, sweep(straight, ["l"], { twist: 3600 }, sqP)], "W");
  check("twisted ten whole turns in 50: refused in words, or a sound solid", sane(tw2), `${tw2.err} ${volume(tw2.body)}`);
  const ell = pathS([poly("e", [[0, 0], [30, 0], [30, 30]], false)]);
  const m = await after([disc(), ell, sweep(ell, ["e"], { corner: "mitre" })], "W");
  check("round an L corner, mitred: the disc times the length along its middle", !m.err && near(volume(m.body), PI * 4 * 60, 1e-3) && sound(m.body), `${volume(m.body)} ${PI * 240} ${m.errors}`);
  const r = await after([disc(), ell, sweep(ell, ["e"], { corner: "round" })], "W");
  // (Rounded, the outside of the corner is a curve inside the mitre's point: a little less.)
  check("...rounded: a sound solid, a little less", !r.err && sound(r.body) && volume(r.body) < volume(m.body) && volume(r.body) > volume(m.body) - PI * 4 * 2, `${volume(r.body)} ${r.errors}`);
  const back = pathS([poly("e", [[0, 0], [30, 0], [0, 0.5]], false)]);
  const v = await after([disc(), back, sweep(back, ["e"])], "W");
  check("a path that turns straight back on itself: refused in words, or a sound solid", sane(v), `${v.err} ${volume(v.body)}`);
  const offp = pathS([line("l", [10, 10], [60, 10])]);
  const o = await after([disc(), offp, sweep(offp, ["l"], { position: "start" })], "W");
  check("a path away from the profile, the profile moved onto its start: the rod along it", !o.err && near(volume(o.body), PI * 4 * 50, 1e-5) && sound(o.body), `${volume(o.body)} ${o.errors}`);
  const helixish = sketch("p", XY(), [{ id: "s", kind: "spline", points: [[0, 0], [20, 10], [40, -10], [60, 0]], closed: false, mode: "fit", z: [0, 10, 20, 30] } as SketchEntity]);
  const s = await after([disc(1), helixish, sweep(helixish, ["s"], {}, disc(1))], "W");
  // (The kernel's usual frame for the profile could not be worked out along it: "could not compute".)
  check("along a curve through space (a spline climbing 30 as it winds): a sound solid, pi x 1 x about 79", !s.err && sound(s.body) && volume(s.body) > PI * 75 && volume(s.body) < PI * 85, `${s.err} ${volume(s.body)}`);
}

// ---------------------------------------------------------------- thread
{
  const cylS = sketch("cs", XY(), [circle("cc", 0, 0, 10)]);
  const post = (h: number): Feature[] => [cylS, extrude("Y", cylS, h)];
  const sideOf = async (fs: Feature[]) => {
    const r: any = await regenerate(fs);
    return faceRef("Y", r.bodies[0].faces.find((f: any) => f.round && !f.round.hole));
  };
  const th = (face: any, more: Record<string, unknown> = {}): Feature => ({ id: "Th", name: "Th", type: "thread", face, pitch: 2, ...more }) as Feature;
  const side = await sideOf(post(30));
  const a = await after([...post(30), th(side)], "Y");
  const plain = PI * 100 * 30;
  check("a post threaded, pitch 2: a sound solid, less than the plain post", !a.err && sound(a.body) && volume(a.body) < plain && volume(a.body) > plain * 0.8, `${volume(a.body)} ${plain} ${a.errors}`);
  const l = await after([...post(30), th(side, { left: true })], "Y");
  check("left-handed: the same volume", !l.err && sound(l.body) && near(volume(l.body), volume(a.body), volume(a.body) * 1e-4), `${volume(l.body)} ${volume(a.body)} ${l.errors}`);
  const st = await after([...post(30), th(side, { starts: 3 })], "Y");
  check("three starts: a sound solid, about the same volume", !st.err && sound(st.body) && near(volume(st.body), volume(a.body), volume(a.body) * 0.02), `${volume(st.body)} ${volume(a.body)} ${st.errors}`);
  const shortSide = await sideOf(post(1.5));
  const sh = await after([...post(1.5), th(shortSide)], "Y");
  check("a post 1.5 tall, pitch 2 (not one whole turn): refused in words, or a sound solid", sane({ ...sh, body: sh.body }), `${sh.err} ${volume(sh.body)}`);
  const huge = await after([...post(30), th(side, { pitch: 40 })], "Y");
  check("pitch 40 on a post 30 tall: refused in words, or a sound solid", sane(huge), `${huge.err} ${volume(huge.body)}`);
  const many = await after([...post(30), th(side, { starts: 50 })], "Y");
  check("50 starts on a post 63 round: refused in words, or a sound solid", sane(many), `${many.err} ${volume(many.body)}`);
  const zero = await after([...post(30), th(side, { starts: 0 })], "Y");
  check("0 starts: refused in words, or as 1", sane(zero), `${zero.err} ${volume(zero.body)}`);
  const cone = sketch("cn", XY(), [poly("cp", [[0, 0], [10, 0], [5, 20], [0, 20]])]);
  const coneS: Feature[] = [{ ...cone, plane: { origin: [0, 0, 0], xDir: [1, 0, 0], normal: [0, -1, 0] } } as Feature, { id: "Y", name: "Y", type: "revolve", source: sec(cone), axis: { origin: [0, 0, 0], dir: [0, 0, 1] }, angle: 360, mode: "new" } as Feature];
  const rc: any = await regenerate(coneS);
  const coneFace = rc.bodies[0]?.faces.find((f: any) => f.type === "CONE");
  const c = coneFace ? await after([...coneS, th(faceRef("Y", coneFace))], "Y") : null;
  check("a thread on a cone's sloped face: refused in words, or a sound solid", !!c && sane(c), `${c?.err} ${c && volume(c.body)}`);
  const holeS = sketch("hs", XY(30), [circle("hc", 0, 0, 4)]);
  const bored: Feature[] = [...post(30), holeS, extrude("D", holeS, -30, "cut", { target: "Y" })];
  const rb: any = await regenerate(bored);
  const bore = faceRef("Y", rb.bodies[0].faces.find((f: any) => f.round?.hole));
  const n = await after([...bored, th(bore, { pitch: 1.25 })], "Y");
  const was = PI * (100 - 16) * 30;
  // (The thread is cut out into the wall: a little less than the plain bore leaves.)
  check("a hole through it threaded, pitch 1.25: a sound solid, a little less than the plain bore leaves", !n.err && sound(n.body) && volume(n.body) < was && volume(n.body) > was * 0.95, `${volume(n.body)} ${was} ${n.errors}`);
  const later = await after([...post(40), th(side)], "Y");
  check("the post made taller after it was threaded: the thread follows (a sound solid, more than before)", !later.err && sound(later.body) && volume(later.body) > volume(a.body) + PI * 100 * 5, `${volume(later.body)} ${later.errors}`);
}

// ---------------------------------------------------------------- connect and wrap, sizes of nothing
{
  const at = (id: string, x: number) => sketch(id, XY(), [rect(`${id}r`, x - 5, -5, x + 5, 5)]);
  const cubes: Feature[] = [at("a", 0), extrude("A", at("a", 0), 10), at("b", 40), extrude("C", at("b", 40), 10)];
  const r: any = await regenerate(cubes);
  const fA = r.bodies.find((b: any) => b.id === "A").faces.find((f: any) => f.normal[0] > 0.99);
  const fC = r.bodies.find((b: any) => b.id === "C").faces.find((f: any) => f.normal[0] < -0.99);
  const con = (more: Record<string, unknown>): Feature => ({ id: "N", name: "N", type: "connect", faces: [faceRef("A", fA), faceRef("C", fC)], mode: "new", ...more }) as Feature;
  const straight = await after([...cubes, con({ bulge: 0 })], "N");
  // From x 5 to x 35, 10 x 10 across.
  check("connect two facing cubes, no bulge: a straight bar 10 x 10 x 30", !straight.err && near(volume(straight.body), 3000, 1), `${volume(straight.body)} ${straight.errors}`);
  for (const [what, more] of [["size 0", { size: 0 }], ["size below 0", { size: -1 }], ["bulge below 0", { bulge: -2 }], ["size 10 times the faces", { size: 10 }]] as [string, Record<string, unknown>][]) {
    const x = await after([...cubes, con(more)], "N");
    check(`connect, ${what}: refused in words, or a sound solid`, sane(x), `${x.err} ${volume(x.body)}`);
  }
  const cyl: Feature[] = [sketch("cs", XY(), [circle("cc", 0, 0, 20)]), extrude("Y", sketch("cs", XY(), [circle("cc", 0, 0, 20)]), 40)];
  const ry: any = await regenerate(cyl);
  const round = faceRef("Y", ry.bodies[0].faces.find((f: any) => f.round && !f.round.hole));
  const front = { origin: [0, -20, 20], xDir: [1, 0, 0], normal: [0, -1, 0] } as PlaneDef;
  const w = (es: SketchEntity[], h: number): Feature[] => [sketch("ws", front, es), { id: "Wr", name: "Wr", type: "wrap", source: profile("ws", es), face: round, height: h } as Feature];
  const base = PI * 400 * 40;
  const okW = await after([...cyl, ...w([rect("r", -5, -5, 5, 5)], 1)], "Y");
  // 10 round at r 20 is half a radian; raised 1: half of (21^2 - 20^2) x 0.5 x 10.
  check("wrap a 10 square round a cylinder of 20, raised 1", !okW.err && near(volume(okW.body) - base, 0.5 * (441 - 400) * 0.5 * 10, 0.05), `${volume(okW.body) - base} ${0.5 * 41 * 0.5 * 10} ${okW.errors}`);
  const zeroW = await after([...cyl, ...w([rect("r", -5, -5, 5, 5)], 0)], "Y");
  check("wrap, height 0: refused in words", !!zeroW.err && sane(zeroW), zeroW.err);
  const deepW = await after([...cyl, ...w([rect("r", -5, -5, 5, 5)], -19.9)], "Y");
  check("wrap sunk 19.9 into a radius of 20: a wedge nearly to the middle", !deepW.err && sound(deepW.body) && near(base - volume(deepW.body), 0.5 * (400 - 0.01) * 0.5 * 10, 0.05), `${base - volume(deepW.body)} ${deepW.errors}`);
  for (const h of [-20, -30, -60]) {
    const x = await after([...cyl, ...w([rect("r", -5, -5, 5, 5)], h)], "Y");
    check(`wrap sunk ${-h} into a radius of 20 (to the middle or past it - a broken body, or at 60 nothing at all): refused in words`, !!x.err && /less deep/.test(x.err), `${x.err} ${volume(x.body) - base}`);
  }
  const offTop = await after([...cyl, ...w([rect("r", -5, 15, 5, 30)], 1)], "Y");
  check("wrap a shape that runs off the top of the face: refused in words, or a sound solid", sane(offTop), `${offTop.err} ${volume(offTop.body) - base}`);
}
check(`the whole file in reasonable time`, performance.now() - t0 < 600000, `${((performance.now() - t0) / 1000).toFixed(0)} s`);
done();
