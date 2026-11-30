// Run: npx tsx tests/edgegaphold.test.ts - a closed shape in a sketch on a face, its distance from the face's edge typed
// (the boxes of src/sketch/edgeGaps.ts), is held there: the face's outline carries each straight edge's reference, the
// sketch gets a curve that follows that edge and a distance from it to the shape, and the shape keeps that distance
// when the body changes. Checked: the gap between a shape and a line for each kind of shape (what the distance holds),
// the solver keeping it, and a plate made wider on the side the shape is held from.
import opencascade from "replicad-opencascadejs";
import { setOC } from "replicad";
import { regenerate } from "../src/kernel/engine";
import { arrangement, regionRef } from "../src/sketch/regions";
import { gapToLine, pointsOf, solve } from "../src/sketch/constraints";
import type { EdgeRef, Feature, PlaneDef, SketchConstraint, SketchEntity, Vec2 } from "../src/doc/types";

setOC(await (opencascade as unknown as () => Promise<any>)());
let failed = 0;
const check = (name: string, ok: boolean, info: unknown = "") => {
  if (!ok) failed++;
  console.log(ok ? "ok  " : "FAIL", name, typeof info === "string" ? info : JSON.stringify(info));
};
const near = (a: number | undefined, b: number, tol = 1e-6) => a !== undefined && Math.abs(a - b) <= tol;

// ---- the gap from a line, square across, to the shape's nearest point
{
  const wall: [Vec2, Vec2] = [[0, 0], [0, 50]];
  const g = (e: SketchEntity) => gapToLine(e, ...wall)?.d;
  check("rectangle: to its near side", near(g({ id: "r", kind: "rect", center: [20, 10], w: 10, h: 4, rotation: 0 }), 15));
  check("turned rectangle: to its nearest corner", near(g({ id: "r", kind: "rect", center: [20, 10], w: 10, h: 4, rotation: Math.PI / 2 }), 18));
  check("circle: to its side", near(g({ id: "c", kind: "circle", center: [20, 10], radius: 3 }), 17));
  check("ellipse turned 90 degrees: to its side across ry", near(g({ id: "e", kind: "ellipse", center: [20, 10], rx: 8, ry: 2, rotation: Math.PI / 2 }), 18));
  check("hexagon: to its corner", near(g({ id: "h", kind: "polygon", center: [20, 10], radius: 5, sides: 6, angle: 0 }), 15));
  check("closed outline: to its nearest point", near(g({ id: "o", kind: "polyline", points: [[12, 0], [30, 0], [30, 8]], closed: true }), 12));
  check("on the other side of the line: the same, measured that way", near(gapToLine({ id: "c", kind: "circle", center: [-20, 10], radius: 3 }, ...wall)?.d, 17));
}

// ---- the solver keeps it: a circle 6 from a held line, made bigger, stays 6 from it
{
  const wall: SketchEntity = { id: "ref-w", kind: "line", a: [0, 0], b: [0, 50], construction: true };
  const c: SketchEntity = { id: "c", kind: "circle", center: [20, 10], radius: 3 };
  const cs: SketchConstraint[] = [
    { id: "g", type: "distance", curves: ["ref-w", "c"], value: 6 },
    { id: "d", type: "dim", curves: ["c"], prop: "diameter", value: 10 },
  ];
  const r = solve([wall, c], cs);
  const C = r.entities.find((e) => e.id === "c") as Extract<SketchEntity, { kind: "circle" }>;
  check("circle held 6 from a line, made 10 across: its side is 6 from the line", r.ok && near(C.radius, 5, 1e-6) && near(C.center[0] - 5, 6, 1e-6), C);
}

// ---- a sketch with no face: a circle's centre held 10 along X from the left side of the rectangle round it
{
  const big: SketchEntity = { id: "big", kind: "rect", center: [50, 30], w: 100, h: 60, rotation: 0 };
  const c: SketchEntity = { id: "c", kind: "circle", center: [30, 20], radius: 5 };
  const left = pointsOf(big).filter((q) => q.p !== "c" && Math.abs(q.at[0]) < 1e-9);
  const x: SketchConstraint = { id: "x", type: "distance", pts: [{ e: "big", p: left[0].p }, { e: "big", p: left[1].p }, { e: "c", p: "c" }], prop: "x", value: 10 };
  const r = solve([big, c], [x], { drag: [{ ref: { e: "c", p: "c" }, to: [10, 20] }] });
  const C = r.entities.find((e) => e.id === "c") as Extract<SketchEntity, { kind: "circle" }>;
  check("X distance from a side: the centre goes 10 from that side, Y as it was", r.ok && near(C.center[0], 10, 1e-6) && near(C.center[1], 20, 1e-6), C);
  // The rectangle made 40 wider (its size typed): the circle stays 10 from its left side, and it does not turn.
  const dims: SketchConstraint[] = [x, { id: "w", type: "dim", curves: ["big"], prop: "w", value: 140 }, { id: "h", type: "dim", curves: ["big"], prop: "h", value: 60 }];
  const wide = solve(r.entities, dims);
  const C2 = wide.entities.find((e) => e.id === "c") as Extract<SketchEntity, { kind: "circle" }>;
  const B2 = wide.entities.find((e) => e.id === "big") as Extract<SketchEntity, { kind: "rect" }>;
  check("the rectangle made wider: the circle 10 from its left side", wide.ok && near(B2.w, 140, 1e-6) && near(C2.center[0] - (B2.center[0] - B2.w / 2), 10, 1e-5), [B2.center, B2.w, C2.center]);
  check("the rectangle made wider: it does not turn", near(Math.sin(2 * B2.rotation), 0, 1e-6), B2.rotation);
}

// ---- a plate, a rectangle on its top held 5 from its left side: the plate made 20 wider to the left
const XY: PlaneDef = { origin: [0, 0, 0], xDir: [1, 0, 0], normal: [0, 0, 1] };
const TOP: PlaneDef = { origin: [0, 0, 10], xDir: [1, 0, 0], normal: [0, 0, 1] };
const plate = (x0: number): Feature[] => {
  const es = [{ id: "p", kind: "polyline", points: [[x0, 0], [60, 0], [60, 30], [x0, 30]], closed: true }];
  return [
    { id: "sA", name: "sA", type: "sketch", plane: XY, entities: es } as Feature,
    { id: "A", name: "A", type: "extrude", source: { kind: "profile", sketch: "sA", regions: arrangement(es as any).regions.map(regionRef) }, distance: 10, mode: "new" } as Feature,
  ];
};
{
  const face = { body: "A", center: [30, 15, 10], normal: [0, 0, 1], area: 1800, step: "A" } as const;
  const bare = { id: "sB", name: "sB", type: "sketch", plane: TOP, attachedTo: face, entities: [] } as unknown as Feature;
  const r0: any = await regenerate([...plate(0), bare]);
  const outline: (SketchEntity & { edge?: EdgeRef })[] = r0.sketchBoundaries?.sB ?? [];
  const left = outline.find((e) => e.kind === "line" && Math.abs(e.a[0]) < 1e-6 && Math.abs(e.b[0]) < 1e-6) as (SketchEntity & { kind: "line"; edge?: EdgeRef }) | undefined;
  check("the face's outline carries its straight edges' references", !!left?.edge?.steps?.length && outline.filter((e) => e.kind === "line").every((e) => !!e.edge), outline.map((e) => [e.id, !!e.edge]));
  if (left?.edge) {
    const held: Feature = {
      ...bare,
      entities: [
        { id: "ref-l", kind: "line", a: left.a, b: left.b, construction: true },
        { id: "r", kind: "rect", center: [10, 15], w: 10, h: 6, rotation: 0 },
      ],
      links: [{ id: "ref-l", edge: left.edge }],
      constraints: [{ id: "g", type: "distance", curves: ["ref-l", "r"], value: 5 }],
    } as unknown as Feature;
    const same: any = await regenerate([...plate(0), held]);
    check("as typed: nothing to move", !same.errors.length && !same.sketchEntities?.sB, same.errors);
    const wide: any = await regenerate([...plate(-20), held]);
    const r = (wide.sketchEntities?.sB ?? []).find((e: SketchEntity) => e.id === "r");
    check("plate made 20 wider to the left: the rectangle is still 5 from that side", !wide.errors.length && near(r?.center[0], -10, 1e-6) && near(r?.center[1], 15, 1e-6), r);
    // Held by its centre (how a rectangle, circle, polygon or ellipse is held): 10 from that side.
    const byCentre = { ...held, constraints: [{ id: "g", type: "distance", pts: [{ e: "r", p: "c" }], curves: ["ref-l"], value: 10 }] } as unknown as Feature;
    const same2: any = await regenerate([...plate(0), byCentre]);
    check("centre held, as typed: nothing to move", !same2.errors.length && !same2.sketchEntities?.sB, same2.errors);
    const wide2: any = await regenerate([...plate(-20), byCentre]);
    const c = (wide2.sketchEntities?.sB ?? []).find((e: SketchEntity) => e.id === "r");
    check("plate made 20 wider to the left: the centre is still 10 from that side", !wide2.errors.length && near(c?.center[0], -10, 1e-6) && near(c?.center[1], 15, 1e-6) && near(c?.w, 10, 1e-6), c);
  }
}

console.log(failed ? `${failed} FAILED` : "all ok");
process.exit(failed ? 1 : 0);
