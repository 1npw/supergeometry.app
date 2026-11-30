// Run: npx tsx tests/movefaces.test.ts - faces moved as one piece (Move/Rotate Faces): a pocket's walls and floor, a
// boss's sides and top, a round hole's wall. Taken out of the body as Delete takes them, and what they made put back
// moved: the old place is plain face again, the feature is the same size where it went (the volume is unchanged), a
// move square to its face keeps it standing in that face (a pocket pushed in goes deeper and stays open, a boss
// pulled out grows), a pocket moved part off the body becomes a notch, a boss turned about its axis stays itself.
// Also Delete with all of a feature's faces: the body as it was before the feature.
import opencascade from "replicad-opencascadejs";
import { measureVolume, setOC } from "replicad";
import { debugBodies, regenerate } from "../src/kernel/engine";
import { arrangement, regionRef } from "../src/sketch/regions";
import type { Feature, PlaneDef, SketchEntity, Vec3 } from "../src/doc/types";

setOC(await (opencascade as unknown as () => Promise<any>)());
let failed = 0;
const check = (name: string, ok: boolean, info: unknown = "") => {
  if (!ok) failed++;
  console.log(ok ? "ok  " : "FAIL", name, typeof info === "string" ? info : JSON.stringify(info));
};

const XY: PlaneDef = { origin: [0, 0, 0], xDir: [1, 0, 0], normal: [0, 0, 1] };
const TOP: PlaneDef = { origin: [0, 0, 20], xDir: [1, 0, 0], normal: [0, 0, 1] };
const sk = (id: string, plane: PlaneDef, es: SketchEntity[]) => ({ id, name: id, type: "sketch", plane, entities: es }) as Feature;
const ex = (id: string, s: string, es: SketchEntity[], d: number, mode: string, extra: object = {}) =>
  ({ id, name: id, type: "extrude", source: { kind: "profile", sketch: s, regions: arrangement(es as any).regions.map(regionRef) }, distance: d, mode, ...(mode === "new" ? {} : { target: "A" }), ...extra }) as unknown as Feature;
const base: SketchEntity[] = [{ id: "b", kind: "rect", center: [30, 20], w: 60, h: 40, rotation: 0 }];
const pocket: SketchEntity[] = [{ id: "p", kind: "rect", center: [15, 20], w: 16, h: 10, rotation: 0 }];
const boss: SketchEntity[] = [{ id: "q", kind: "rect", center: [45, 12], w: 10, h: 8, rotation: 0 }];
const hole: SketchEntity[] = [{ id: "h", kind: "circle", center: [45, 30], radius: 3 }];
const thru: SketchEntity[] = [{ id: "t", kind: "circle", center: [30, 30], radius: 2 }];
const feats: Feature[] = [
  sk("s0", XY, base), ex("A", "s0", base, 20, "new"),
  sk("s1", TOP, pocket), ex("P", "s1", pocket, -8, "cut"),
  sk("s2", TOP, boss), ex("Q", "s2", boss, 10, "join"),
  sk("s3", TOP, hole), ex("H", "s3", hole, -6, "cut"),
  sk("s4", TOP, thru), ex("T", "s4", thru, -20, "cut", { extent: "through" }),
];
const r0: any = await regenerate(feats);
const b = r0.bodies[0];
const vol = () => Math.abs(measureVolume(debugBodies().get(b.id)!));
const v0 = vol();
check("the block with a pocket, a boss, a hole and a hole through", !r0.errors.length && Math.abs(v0 - (60 * 40 * 20 - 16 * 10 * 8 + 10 * 8 * 10 - Math.PI * 9 * 6 - Math.PI * 4 * 20)) < 1e-3, v0);
const inBox = (c: number[], lo: number[], hi: number[]) => c.every((v, k) => v > lo[k] - 1e-6 && v < hi[k] + 1e-6);
const pick = (lo: number[], hi: number[], round = false) =>
  b.faces.filter((f: any) => inBox(f.center, lo, hi) && (!round || f.type !== "PLANE")).map((f: any) => ({ body: b.id, center: f.center, normal: f.normal, area: f.area }));
const groups = {
  pocket: pick([7, 15, 12], [23, 25, 19.999]),
  boss: pick([40, 8, 20.001], [50, 16, 30]),
  hole: pick([42, 27, 14], [48, 33, 19.999]),
  thru: pick([27.5, 27.5, 0], [32.5, 32.5, 20], true),
};
check("the faces picked: 5 of the pocket, 5 of the boss, 2 of the hole, 1 through", [groups.pocket.length, groups.boss.length, groups.hole.length, groups.thru.length].join() === "5,5,2,1");

const run = async (extra: Feature) => {
  const r: any = await regenerate([...feats, extra]);
  return { errors: r.errors.map((e: any) => e.message ?? String(e)), dv: r.errors.length ? NaN : vol() - v0, faces: r.bodies[0]?.faces ?? [] };
};
const has = (faces: any[], c: number[], tol = 0.01) => faces.some((f: any) => f.center.every((v: number, k: number) => Math.abs(v - c[k]) < tol));

// ---- deleted together: as if never made
{
  const want: Record<string, number> = { pocket: 16 * 10 * 8, boss: -10 * 8 * 10, hole: Math.PI * 9 * 6, thru: Math.PI * 4 * 20 };
  for (const [name, faces] of Object.entries(groups)) {
    const r = await run({ id: "del", name: "Delete", type: "deleteGeom", body: b.id, faces, edges: [], vertices: [] } as Feature);
    check(`delete the ${name}'s faces: the body as it was without it`, !r.errors.length && Math.abs(r.dv - want[name]) < 1e-3, { errors: r.errors, dv: r.dv });
  }
}

// ---- moved
const move = (faces: any[], translate: Vec3, rotate?: object) => run({ id: "mv", name: "Move Faces", type: "moveFace", faces, axis: [0, 0, 1], translate, ...(rotate ? { rotate } : {}) } as unknown as Feature);
{
  const r = await move(groups.pocket, [0, 8, 0]);
  check("pocket moved 8 along Y: the same size, its floor there", !r.errors.length && Math.abs(r.dv) < 1e-3 && has(r.faces, [15, 28, 12]) && !has(r.faces, [15, 20, 12]), r.errors);
}
{
  const r = await move(groups.boss, [-10, 10, 0]);
  check("boss moved: the same size, its top there", !r.errors.length && Math.abs(r.dv) < 1e-3 && has(r.faces, [35, 22, 30]) && !has(r.faces, [45, 12, 30]), r.errors);
}
{
  const r = await move(groups.hole, [-5, -3, 0]);
  check("hole moved: its bottom there", !r.errors.length && Math.abs(r.dv) < 1e-3 && has(r.faces, [40, 27, 14]), r.errors);
}
{
  const r = await move(groups.thru, [5, 0, 0]);
  check("hole through moved: still through, the same size", !r.errors.length && Math.abs(r.dv) < 1e-3 && has(r.faces, [35, 30, 10], 0.5), r.errors);
}
{
  const r = await move(groups.pocket, [0, 0, -3]);
  check("pocket pushed 3 in: 3 deeper and still open (not sealed inside)", !r.errors.length && Math.abs(r.dv + 16 * 10 * 3) < 1e-3 && has(r.faces, [15, 20, 9]) && has(r.faces, [7, 20, 14.5]), r.errors);
}
{
  const r = await move(groups.pocket, [0, 0, 3]);
  check("pocket pulled 3 out: 3 shallower", !r.errors.length && Math.abs(r.dv - 16 * 10 * 3) < 1e-3 && has(r.faces, [15, 20, 15]), r.errors);
}
{
  const r = await move(groups.boss, [0, 0, 4]);
  check("boss pulled 4 out: 4 taller, standing on its face (not floating)", !r.errors.length && Math.abs(r.dv - 10 * 8 * 4) < 1e-3 && has(r.faces, [45, 12, 34]), r.errors);
}
{
  const r = await move(groups.boss, [0, 0, -4]);
  check("boss pushed 4 in: 4 shorter", !r.errors.length && Math.abs(r.dv + 10 * 8 * 4) < 1e-3 && has(r.faces, [45, 12, 26]), r.errors);
}
{
  const r = await move(groups.pocket, [-12, 0, 0]);
  check("pocket moved part off the body: a notch (what is off it is gone)", !r.errors.length && Math.abs(r.dv - 5 * 10 * 8) < 1e-3, { errors: r.errors, dv: r.dv });
}
{
  const r = await move(groups.boss, [0, 0, 0], { origin: [45, 12, 20], axis: [0, 0, 1], angle: 30 });
  check("boss turned 30 degrees about its axis: the same size", !r.errors.length && Math.abs(r.dv) < 1e-3 && has(r.faces, [45, 12, 30]), r.errors);
}
{
  const some = groups.pocket.slice(0, 2);
  const r = await move(some, [0, 5, 0]);
  check("two walls of the pocket only: refused or the same size", r.errors.length > 0 || Math.abs(r.dv) < 1e-3, r.errors);
}

// ---- curved: an ellipse pocket, a round boss, a slot (lines and arcs) cut, a spline hole through - each moved and
// deleted. Each moved one is checked against the same shape drawn where it went (measured with a spline surface in
// the body the volume is a little off, and differently once the body is built again).
{
  const BIG: SketchEntity[] = [{ id: "b", kind: "rect", center: [50, 40], w: 100, h: 80, rotation: 0 }];
  const spline = (dx: number, dy: number): SketchEntity[] => [{ id: "s", kind: "spline", points: [[14, 56], [26, 55], [27, 65], [15, 64]].map(([x, y]) => [x + dx, y + dy] as [number, number]), closed: true, mode: "fit" }];
  const sh = (p: number[], t: Vec3) => [p[0] + t[0], p[1] + t[1]] as [number, number];
  const shifted = (es: SketchEntity[], t: Vec3): SketchEntity[] =>
    es.map((e: any) => ({ ...e, ...(e.center ? { center: sh(e.center, t) } : {}), ...(e.a ? { a: sh(e.a, t), b: sh(e.b, t) } : {}), ...(e.m ? { m: sh(e.m, t) } : {}), ...(e.points ? { points: e.points.map((q: number[]) => sh(q, t)) } : {}) }));
  const curved: SketchEntity[][] = [
    [{ id: "e", kind: "ellipse", center: [20, 20], rx: 8, ry: 4, rotation: 0.3 }],
    [{ id: "c", kind: "circle", center: [55, 20], radius: 6 }],
    [
      { id: "l1", kind: "line", a: [44, 56], b: [56, 56] },
      { id: "a1", kind: "arc", a: [56, 56], m: [60, 60], b: [56, 64] },
      { id: "l2", kind: "line", a: [56, 64], b: [44, 64] },
      { id: "a2", kind: "arc", a: [44, 64], m: [40, 60], b: [44, 56] },
    ] as SketchEntity[],
    spline(0, 0),
  ];
  const cf = (sp: SketchEntity[][]): Feature[] => [
    sk("c0", XY, BIG), ex("A", "c0", BIG, 20, "new"),
    sk("c1", TOP, sp[0]), ex("E", "c1", sp[0], -8, "cut"),
    sk("c2", TOP, sp[1]), ex("C", "c2", sp[1], 8, "join"),
    sk("c3", TOP, sp[2]), ex("L", "c3", sp[2], -5, "cut"),
    sk("c4", TOP, sp[3]), { ...ex("S", "c4", sp[3], -20, "cut"), extent: "through" } as Feature,
  ];
  const rc: any = await regenerate(cf(curved));
  const B = rc.bodies[0];
  const cvol = () => Math.abs(measureVolume(debugBodies().get(B.id)!));
  const c0 = cvol();
  const plain = 100 * 80 * 20;
  const at = (lo: number[], hi: number[]) => B.faces.filter((f: any) => inBox(f.center, lo, hi)).map((f: any) => ({ body: B.id, center: f.center, normal: f.normal, area: f.area }));
  const sets: [string, any[], Vec3, number[]][] = [
    ["ellipse pocket", at([10, 14, 12], [30, 26, 19.999]), [10, 10, 0], [30, 30, 12]],
    ["round boss", at([48, 13, 20.001], [62, 27, 28]), [0, 10, 0], [55, 30, 28]],
    ["slot", at([39, 55, 15], [61, 65, 19.999]), [20, 0, 0], [70, 60, 15]],
    ["spline hole through", at([10, 50, 0.001], [32, 70, 19.999]).filter((f: any) => !(Math.abs(f.normal[2]) > 0.999)), [60, 0, 0], []],
  ];
  check("the curved faces picked: 2 of the ellipse pocket, 2 of the round boss, 5 of the slot, 1 spline wall", sets.map((x) => x[1].length).join() === "2,2,5,1", sets.map((x) => x[1].length));
  const wantDel: Record<string, number> = {};
  for (const [k, [name, faces, t, there]] of sets.entries()) {
    const r: any = await regenerate([...cf(curved), { id: "mv", name: "Move Faces", type: "moveFace", faces, axis: [0, 0, 1], translate: t } as unknown as Feature]);
    const v = r.errors.length ? NaN : cvol();
    const drawn: any = await regenerate(cf(curved.map((es, j) => (j === k ? shifted(es, t) : es))));
    const want = Math.abs(measureVolume(debugBodies().get(drawn.bodies[0].id)!));
    check(`${name} moved: the same as drawn there`, !r.errors.length && Math.abs(v - want) < 1e-3 && (!there.length || has(r.bodies[0].faces, there)), { errors: r.errors, v, want });
    const d: any = await regenerate([...cf(curved), { id: "del", name: "Delete", type: "deleteGeom", body: B.id, faces, edges: [], vertices: [] } as Feature]);
    wantDel[name] = d.errors.length ? NaN : cvol();
    check(`${name} deleted: gone, the rest kept`, !d.errors.length && cvol() !== c0 && d.bodies[0].faces.length < B.faces.length, d.errors.map((e: any) => e.message ?? e));
  }
  // All four deleted one after another: the plain block.
  let all = cf(curved);
  for (const [, faces] of sets) {
    const pre: any = await regenerate(all);
    const now = pre.bodies[0].faces;
    const refs = faces.map((f: any) => now.find((g: any) => g.center.every((v: number, k: number) => Math.abs(v - f.center[k]) < 1e-6) && Math.abs(g.area - f.area) < 1e-6)).filter(Boolean).map((g: any) => ({ body: B.id, center: g.center, normal: g.normal, area: g.area }));
    all = [...all, { id: `del${all.length}`, name: "Delete", type: "deleteGeom", body: B.id, faces: refs, edges: [], vertices: [] } as Feature];
  }
  const rAll: any = await regenerate(all);
  check("all four deleted: the plain block", !rAll.errors.length && Math.abs(cvol() - plain) < 1e-3, { errors: rAll.errors.map((e: any) => e.message ?? e), v: cvol() });
}

console.log(failed ? `${failed} FAILED` : "all ok");
process.exit(failed ? 1 : 0);
