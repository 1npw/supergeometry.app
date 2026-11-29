// Run: npx tsx tests/angleswap.test.ts
// A second angle set on a line that already has one: the first stays what it was. Measuring an angle turns a line
// end for end where that is needed (both lines point away from where they meet), and an angle already on that line
// is measured along its direction - it has to be said the other way round, or the solver swings the other line over.
import type { SketchConstraint, SketchEntity, Vec2 } from "../src/doc/types";
import { addStrict, swapLineEnds } from "../src/sketch/constraints";
import { angleLines } from "../src/sketch/edit";
import { check, done, near } from "./kit";

const L = (id: string, a: Vec2, b: Vec2): SketchEntity => ({ id, kind: "line", a, b }) as SketchEntity;
const join = (id: string, e1: string, p1: string, e2: string, p2: string): SketchConstraint => ({ id, type: "coincident", pts: [{ e: e1, p: p1 }, { e: e2, p: p2 }] }) as SketchConstraint;
const line = (es: SketchEntity[], id: string) => es.find((e) => e.id === id) as Extract<SketchEntity, { kind: "line" }>;

/** The angle of two lines set as the sketch does it. */
function setAngle(es: SketchEntity[], cs: SketchConstraint[], id1: string, id2: string, deg: number) {
  const r = angleLines(es, id1, id2, deg)!;
  const res = addStrict(r.entities, swapLineEnds(cs, r.swapped), [{ id: `ang-${id1}-${id2}`, type: "dim", curves: [id1, id2], prop: "angle", value: deg } as SketchConstraint], { fixed: new Set([id1]) });
  return { ok: res.ok, es: res.result.entities, cs: res.constraints };
}

{
  // A trapezoid: bottom 70 long, the right side leaning in, a top of 30, the left side back to the start.
  const es = [L("bottom", [70, 0], [0, 0]), L("right", [70, 0], [50, 40]), L("top", [50, 40], [20, 40]), L("left", [20, 40], [0, 0])];
  const cs: SketchConstraint[] = [
    { id: "fix", type: "fix", pts: [{ e: "bottom", p: "b" }], at: [0, 0] } as SketchConstraint,
    { id: "h1", type: "horizontal", curves: ["bottom"] } as SketchConstraint,
    { id: "h2", type: "horizontal", curves: ["top"] } as SketchConstraint,
    join("j1", "bottom", "a", "right", "a"),
    join("j2", "right", "b", "top", "a"),
    join("j3", "top", "b", "left", "a"),
    join("j4", "left", "b", "bottom", "b"),
  ];
  const one = setAngle(es, cs, "right", "top", 116.5651);
  check("the angle of the right side and the top, as it stands: taken, nothing moves", one.ok && near(line(one.es, "top").b[0] + line(one.es, "top").a[0], 70, 0.01) && near(Math.min(line(one.es, "top").a[0], line(one.es, "top").b[0]), 20, 0.01), JSON.stringify(one.es));
  const two = setAngle(one.es, one.cs, "right", "bottom", 63.4349);
  const top = line(two.es, "top");
  const xs = [top.a[0], top.b[0]].sort((p, q) => p - q);
  check("...then the angle of the right side and the bottom: taken", two.ok);
  check("...and the top is where it was (from 20 to 50): its far end did not swing over to the other side", near(xs[0], 20, 0.01) && near(xs[1], 50, 0.01), JSON.stringify(top));
  const left = line(two.es, "left");
  check("...the left side is as long as it was (44.72)", near(Math.hypot(left.b[0] - left.a[0], left.b[1] - left.a[1]), Math.hypot(20, 40), 0.01));
  check("...both angles are still on the sketch, each the number it was given", two.cs.filter((c) => c.type === "dim" && c.prop === "angle").map((c) => c.value).join() === "116.5651,63.4349", JSON.stringify(two.cs.filter((c) => c.prop === "angle")));
}
{
  const cs: SketchConstraint[] = [
    { id: "a", type: "dim", curves: ["p", "q"], prop: "angle", value: 30 } as SketchConstraint,
    { id: "b", type: "dim", curves: ["p"], prop: "angle", value: 45 } as SketchConstraint,
    { id: "c", type: "dim", curves: ["p"], prop: "angle", value: -100, expr: "tilt" } as SketchConstraint,
    { id: "d", type: "dim", curves: ["p"], prop: "length", value: 12 } as SketchConstraint,
    join("e", "p", "a", "q", "b"),
  ];
  const one = swapLineEnds(cs, ["p"]);
  check("one line of two turned end for end: their angle is the number it was, measured the other way along that line", one[0].value === 30 && one[0].rev?.[0] === true && one[0].rev?.[1] === false);
  check("...its own angle is half a turn on (45 becomes -135, -100 becomes 80), a formula with it", one[1].value === -135 && one[2].value === 80 && one[2].expr === "(tilt)+180");
  check("...its length is its length, and its joined end is named by the other letter", one[3].value === 12 && one[4].pts![0].p === "b" && one[4].pts![1].p === "b");
  const both = swapLineEnds(cs, ["p", "q"]);
  check("both lines turned: their angle stays, measured the other way along both", both[0].value === 30 && both[0].rev?.[0] === true && both[0].rev?.[1] === true);
  check("...and turned back: as it began", swapLineEnds(both, ["p", "q"])[0].rev?.every((x) => !x) === true);
  check("none turned: the very same list", swapLineEnds(cs, []) === cs);
}
done();
