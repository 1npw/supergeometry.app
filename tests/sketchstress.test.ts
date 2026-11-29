// Run: npx tsx tests/sketchstress.test.ts
// Sketch tools at their edges: closed shapes found among circles that lap, touch or lie on one another, shapes far
// out and hair thin; outlines offset in and out past collapse; corners rounded past the room they have; curves
// mirrored and the shapes they close kept the same size.
import type { SketchEntity, Vec2 } from "../src/doc/types";
import { arrangement } from "../src/sketch/regions";
import { filletCorner, mirrorXf, offsetChain, offsetSeveral, transformEntity, trim, extend, splitEntity } from "../src/sketch/edit";
import { overlaps } from "../src/sketch/overlaps";
import { check, done, near } from "./kit";

const PI = Math.PI;
const L = (id: string, a: Vec2, b: Vec2): SketchEntity => ({ id, kind: "line", a, b }) as SketchEntity;
const C = (id: string, c: Vec2, r: number): SketchEntity => ({ id, kind: "circle", center: c, radius: r }) as SketchEntity;
const A = (id: string, a: Vec2, m: Vec2, b: Vec2): SketchEntity => ({ id, kind: "arc", a, m, b }) as SketchEntity;
const P = (id: string, points: Vec2[], closed = true): SketchEntity => ({ id, kind: "polyline", points, closed }) as SketchEntity;
const square = (s: number, x = 0, y = 0): SketchEntity[] => [L("s1", [x, y], [x + s, y]), L("s2", [x + s, y], [x + s, y + s]), L("s3", [x + s, y + s], [x, y + s]), L("s4", [x, y + s], [x, y])];
const areas = (es: SketchEntity[]) => arrangement(es).regions.map((r) => Math.abs(r.area)).sort((a, b) => a - b);
const total = (es: SketchEntity[]) => areas(es).reduce((s, a) => s + a, 0);
/** The area a closed outline of curves goes round (the shape it makes, holes or not). */
const outlineArea = (es: SketchEntity[]) => total(es);
const rel = (a: number, b: number, k = 1e-3) => Math.abs(a - b) <= k * Math.max(1, Math.abs(b));

// ---------------------------------------------------------------- shapes found
{
  const lens = 200 * Math.acos(0.5) - 5 * Math.sqrt(300);
  const a = areas([C("a", [0, 0], 10), C("b", [10, 0], 10)]);
  check("two circles lapping: three shapes, the lens and two crescents", a.length === 3 && rel(a[0], lens, 3e-3) && rel(a[1], 100 * PI - lens, 3e-3) && rel(a[2], 100 * PI - lens, 3e-3), a);
  const t = areas([P("r", [[0, 0], [20, 0], [20, 20], [0, 20]]), C("c", [10, 10], 10)]);
  check("a circle touching all four sides of a square: the circle and four corners", t.length === 5 && rel(t[4], 100 * PI, 3e-3) && t.slice(0, 4).every((x) => rel(x, (400 - 100 * PI) / 4, 3e-3)), t);
  const same = areas([C("a", [0, 0], 10), C("b", [0, 0], 10)]);
  check("two circles one on the other: one shape", same.length === 1 && rel(same[0], 100 * PI), same);
  const kiss = areas([C("a", [0, 0], 10), C("b", [20, 0], 10)]);
  check("two circles touching at a point: two shapes", kiss.length === 2 && kiss.every((x) => rel(x, 100 * PI)), kiss);
  const inner = areas([C("a", [0, 0], 10), C("b", [5, 0], 5)]);
  check("a circle inside another, touching it at a point: two shapes", inner.length === 2 && rel(inner[0], 25 * PI) && rel(inner[1], 75 * PI), inner);
  const thin = areas([P("r", [[0, 0], [10, 0], [10, 1e-4], [0, 1e-4]])]);
  check("a rectangle a ten-thousandth tall: one shape (or none, said plainly)", thin.length <= 1 && (!thin.length || rel(thin[0], 1e-3, 1e-2)), thin);
  const far = areas([P("r", [[1e6, 1e6], [1e6 + 10, 1e6], [1e6 + 10, 1e6 + 10], [1e6, 1e6 + 10]])]);
  check("a 10 x 10 square a kilometre out: one shape of 100", far.length === 1 && rel(far[0], 100, 1e-6), far);
  const star: Vec2[] = [0, 2, 4, 1, 3].map((k) => [10 * Math.cos(PI / 2 + (2 * PI * k) / 5), 10 * Math.sin(PI / 2 + (2 * PI * k) / 5)]);
  const s = areas([P("st", star)]);
  check("a five-pointed star drawn as one crossing outline: five points and the middle", s.length === 6, s.map((x) => x.toFixed(3)));
  const twice = areas([...square(10), ...square(10).map((e) => ({ ...e, id: e.id + "x" }))]);
  check("a square drawn twice, one over the other: one shape", twice.length === 1 && rel(twice[0], 100), twice);
  const gap = areas([L("a", [0, 0], [10, 0]), L("b", [10, 0], [10, 10]), L("c", [10, 10], [0, 10]), L("d", [0, 10], [0, 1e-4])]);
  check("a square whose last line stops a ten-thousandth short: no shape, or one closed (not a broken one)", gap.length === 0 || (gap.length === 1 && rel(gap[0], 100, 1e-3)), gap);
  const t0 = performance.now();
  const many: SketchEntity[] = [];
  for (let i = 0; i < 20; i++) for (let j = 0; j < 20; j++) many.push(C(`c${i}-${j}`, [i * 15, j * 15], 10));
  const m = areas(many);
  const ms = performance.now() - t0;
  // 400 circles each lapping its neighbours: their union is the grid's outline round, the shapes many.
  check("400 lapping circles: shapes found, in reasonable time", m.length > 400 && ms < 15000, `${m.length} shapes, ${ms.toFixed(0)} ms`);
}

// ---------------------------------------------------------------- offsets
{
  const sq = square(20);
  const grown = offsetChain(sq, "s1", 2);
  check("a square offset out by 2: 24 x 24, corners sharp", !!grown && rel(outlineArea(grown!.filter((e) => !sq.some((q) => q.id === e.id))), 576), grown && outlineArea(grown.filter((e) => !sq.some((q) => q.id === e.id))));
  const shrunk = offsetChain(sq, "s1", -9.999);
  const sOut = shrunk?.filter((e) => !sq.some((q) => q.id === e.id));
  check("in by 9.999: a square 0.002 across", !!sOut && sOut.length === 4, sOut?.length);
  for (const d of [-10, -10.5, -50]) {
    const g = offsetChain(sq, "s1", d);
    const out = g?.filter((e) => !sq.some((q) => q.id === e.id)) ?? [];
    const bad = out.some((e) => e.kind === "line" && (!Number.isFinite(e.a[0]) || !Number.isFinite(e.b[1])));
    // In by 10 or more there is nothing left of a 20 square: nothing, never curves turned inside out.
    check(`in by ${-d}: nothing made (it collapses)`, (g === null || out.length === 0 || total(out) < 1e-9) && !bad, out.map((e: any) => [e.a, e.b]));
  }
  // A slot: two straight sides 20 long, two half circle ends of radius 5.
  const slot = [L("t", [0, 5], [20, 5]), A("r", [20, 5], [25, 0], [20, -5]), L("u", [20, -5], [0, -5]), A("l", [0, -5], [-5, 0], [0, 5])];
  check("the slot: 20 x 10 and a circle of 5", rel(total(slot), 200 + 25 * PI), total(slot));
  const sg = offsetChain(slot, "t", 1)?.filter((e) => !slot.some((q) => q.id === e.id));
  check("the slot offset out by 1: 20 x 12 and a circle of 6", !!sg && rel(total(sg), 240 + 36 * PI), sg && total(sg));
  const si = offsetChain(slot, "t", -4.5)?.filter((e) => !slot.some((q) => q.id === e.id));
  check("in by 4.5: 20 x 1 and a circle of 0.5", !!si && rel(total(si), 20 + 0.25 * PI), si && total(si));
  const sx = offsetChain(slot, "t", -5)?.filter((e) => !slot.some((q) => q.id === e.id)) ?? [];
  check("in by 5 (its ends shrink to points): nothing, or only a line, never a shape", total(sx) < 1e-6, sx.map((e) => e.kind));
  // An L outline: one corner turned in.
  const ell = P("l", [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]]);
  const eg = offsetSeveral([ell], 1);
  // Out by 1 with sharp corners: perimeter x 1 + (5 convex - 1 concave) x 1.
  check("an L offset out by 1: its area grows by the perimeter and four corners", !!eg && rel(total(eg), 500 + 120 + 4), eg && total(eg));
  const ei = offsetSeveral([ell], -4.9);
  check("in by 4.9: arms 0.2 wide - still one L", !!ei && areas(ei).length === 1 && rel(total(ei), (30 - 9.8) * 0.2 + (30 - 9.8 - 0.2) * 0.2, 1e-2), ei && areas(ei));
  const gone = offsetSeveral([ell], -5);
  check("the L in by 5 (half its arms' width): nothing", gone.length === 0 || total(gone) < 1e-9, gone);
  const open = offsetSeveral([P("o", [[0, 0], [10, 0], [10, 10]], false)], 1)[0] as any;
  const side = open ? [[0, 1], [9, 1], [9, 10]] : [];
  const side2 = open ? [[0, -1], [11, -1], [11, 10]] : [];
  const sameAs = (q: number[][]) => open && open.points.length === 3 && open.points.every((p: number[], i: number) => near(p[0], q[i][0], 1e-9) && near(p[1], q[i][1], 1e-9));
  check("an open polyline with a corner, offset by 1: each side moved 1, its corner sharp, its ends square", sameAs(side) || sameAs(side2), open?.points);
  // A square outline with a tiny notch in one side (its point into the shape): moved in, the notch's sharp point
  // stays sharp and reaches further in - one shape, not crossing itself.
  const jag = P("j", [[0, 0], [10, 0], [10.0, 4.9], [9.8, 5], [10, 5.1], [10, 10], [0, 10]]);
  const jj = offsetSeveral([jag], -1);
  check("an outline with a tiny notch, moved in: one shape a little under 8 x 8", jj.length === 1 && areas(jj).length === 1 && total(jj) > 60 && total(jj) < 64, jj.length ? [areas(jj), (jj[0] as any).points] : jj);
  const circleOff = offsetSeveral([C("c", [0, 0], 5)], -5);
  check("a circle offset in by its radius: nothing", circleOff.length === 0 || circleOff.every((e) => e.kind !== "circle" || (e as any).radius > 0), circleOff);
}

// ---------------------------------------------------------------- corners rounded
{
  const sq = square(20);
  const r5 = filletCorner(sq, [20, 20], 5, 1);
  check("a square's corner rounded by 5: a quarter circle's worth less", !!r5 && rel(total(r5!), 400 - (25 - 25 * PI / 4)), r5 && total(r5));
  const r20 = filletCorner(sq, [20, 20], 20, 1);
  check("rounded by 20 (the whole side): the corner a quarter circle of 20", !r20 || rel(total(r20), 400 * PI / 4), r20 && total(r20));
  const r25 = filletCorner(sq, [20, 20], 25, 1);
  check("rounded by 25, more than the sides have: refused (nothing), not curves past their ends", r25 === null || (areas(r25).length >= 1 && total(r25) <= 400 + 1e-6), r25 && areas(r25));
  const r0 = filletCorner(sq, [20, 20], 0, 1);
  check("rounded by 0: nothing changes, or refused", r0 === null || rel(total(r0), 400), r0 && total(r0));
  const rneg = filletCorner(sq, [20, 20], -3, 1);
  check("rounded by less than 0: refused", rneg === null, rneg && total(rneg));
  // A sharp corner: 10 degrees between its lines.
  const tip: Vec2 = [40, 40 * Math.tan((10 * PI) / 180)];
  const wedge = [L("a", [0, 0], [40, 0]), L("b", [40, 0], tip), L("c", tip, [0, 0])];
  const w = filletCorner(wedge, [0, 0], 2, 1);
  check("a 10 degree corner rounded by 2: a sound shape, a little smaller", !!w && areas(w!).length === 1 && total(w!) < total(wedge) && total(w!) > total(wedge) - 50, w && [total(wedge), total(w)]);
  // Two neighbouring corners each rounded by half the side between them: the side is all round.
  const two = filletCorner(filletCorner(sq, [20, 20], 10, 1)!, [0, 20], 10, 1);
  check("two corners each rounded by half the side: the top a half circle", !!two && rel(total(two!), 400 - 2 * (100 - 25 * PI)), two && total(two));
}

// ---------------------------------------------------------------- mirrored
{
  const half = [A("a", [-10, 0], [0, 10], [10, 0]), L("d", [10, 0], [-10, 0])];
  const across = (es: SketchEntity[], a: Vec2, b: Vec2) => es.map((e) => transformEntity(e, mirrorXf(a, b), true));
  const m = across(half, [0, -3], [7, -10]);
  check("a half circle mirrored across a slanted line: the same size shape", rel(total(m), 50 * PI), total(m));
  const ell: SketchEntity = { id: "e", kind: "ellipse", center: [0, 0], rx: 10, ry: 4, rotation: 0.3, a0: 0.2, sweep: 2.5 } as SketchEntity;
  const ends = (e: any) => [0, e.sweep].map((t: number) => {
    const u = e.a0 + t;
    const [c, s] = [Math.cos(e.rotation), Math.sin(e.rotation)];
    const x = e.rx * Math.cos(u), y = e.ry * Math.sin(u);
    return [e.center[0] + x * c - y * s, e.center[1] + x * s + y * c] as Vec2;
  });
  const [p, q] = ends(ell);
  const shape = [ell, L("ch", q, p)];
  const before = total(shape);
  const mm = across(shape, [3, 1], [5, 9]);
  check("a part of an ellipse closed by a line, mirrored: the same size shape", before > 1 && rel(total(mm), before), [before, total(mm)]);
  const mm2 = across(mm, [3, 1], [5, 9]);
  const back = mm2[0] as any;
  check("... mirrored back: where it began", near(back.center[0], 0, 1e-9) && near(back.center[1], 0, 1e-9) && rel(total(mm2), before), back);
  const sp: SketchEntity = { id: "sp", kind: "spline", points: [[0, 0], [5, 8], [10, 0]], closed: false, mode: "fit" } as SketchEntity;
  const spShape = [sp, L("base", [10, 0], [0, 0])];
  const sb = total(spShape);
  const sm = across(spShape, [0, 0], [0, 1]);
  check("a spline closed by a line, mirrored: the same size shape", sb > 1 && rel(total(sm), sb, 1e-3), [sb, total(sm)]);
  const zero = across(half, [1, 1], [1, 1]);
  const finite = zero.every((e: any) => JSON.stringify(e).indexOf("null") < 0);
  check("mirrored across a line of no length: nothing broken (left where it is, or refused)", finite, zero);
}

// ---------------------------------------------------------------- trim, extend, split
{
  const cross = [L("h", [0, 0], [20, 0]), L("v", [10, -10], [10, 10])];
  const t = trim(cross, "h", [15, 0]);
  const h = t.find((e) => e.id === "h") as any;
  check("trim the right half of a line crossed in the middle: it ends at the crossing", t.length === 2 && !!h && near(Math.max(h.a[0], h.b[0]), 10, 1e-9), t);
  const t2 = trim([L("h", [0, 0], [20, 0])], "h", [5, 0]);
  check("trim a line nothing crosses: it goes", t2.length === 0, t2);
  const ring = [C("c", [0, 0], 10), L("h", [-20, 0], [20, 0])];
  const t3 = trim(ring, "c", [0, 10]);
  check("trim the top of a circle cut across: a half circle left", t3.some((e) => e.kind === "arc") && !t3.some((e) => e.kind === "circle"), t3.map((e) => e.kind));
  const ex = extend([L("a", [0, 0], [5, 0]), L("w", [10, -5], [10, 5])], "a", [5, 0]);
  const a = ex?.find((e) => e.id === "a") as any;
  check("extend a line to the wall it points at", !!a && near(Math.max(a.a[0], a.b[0]), 10, 1e-9), a);
  const ex2 = extend([L("a", [0, 0], [5, 0]), L("w", [10, 1], [10, 5])], "a", [5, 0]);
  check("extend a line that points at nothing: refused (null) or as it was", ex2 === null || near(Math.max((ex2.find((e) => e.id === "a") as any).b[0], (ex2.find((e) => e.id === "a") as any).a[0]), 5, 1e-9), ex2);
  const sp = splitEntity([L("a", [0, 0], [10, 0])], "a", "b", [10, 0]);
  check("split a line at its very end: refused, or no piece of no length", sp === null || sp.every((e: any) => e.kind !== "line" || Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) > 1e-9), sp);
  const sc = splitEntity([C("c", [0, 0], 5)], "c", "d", [5, 0]);
  check("split a circle: two arcs that go all round", !sc || sc.length === 2, sc?.map((e) => e.kind));
}

// ---------------------------------------------------------------- overlaps at the edges
{
  const o = overlaps([L("a", [0, 0], [1e-7, 0]), L("b", [0, 0], [1e-7, 0])]);
  check("two lines of no length to speak of, one on the other: nothing broken", Array.isArray(o), o);
  const big = overlaps([L("a", [0, 0], [1e6, 0]), L("b", [5e5, 0], [2e6, 0])]);
  check("two lines a kilometre long lapping by half: the stretch they share", big.length === 1, big);
  const arcs = overlaps([A("a", [-10, 0], [0, 10], [10, 0]), A("b", [0, 10], [10 * Math.cos(PI / 4), 10 * Math.sin(PI / 4)], [10, 0])]);
  // (Arcs are not looked at for lying on one another: only lines and circles are - by design, so far.)
  check("an arc lying on part of another: nothing broken", Array.isArray(arcs), arcs);
  const circ = overlaps([C("a", [0, 0], 10), C("b", [0, 0], 10)]);
  check("two circles one on the other: one overlap", circ.length === 1, circ);
}
done();
