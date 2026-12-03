// Run: npx tsx tests/mirrorcorners.test.ts
// A rectangle or polygon mirrored (not copied) has its corners named in another order (k0..kN go round the other
// way): what was tied to a corner - a line's end joined to it - stays tied to that same corner, mirrored.
import type { SketchConstraint, SketchEntity } from "../src/doc/types";
import { mirrorXf, transformEntity } from "../src/sketch/edit";
import { constraintError, cornersRenamed, pointOf } from "../src/sketch/constraints";

let failed = 0;
const check = (name: string, ok: boolean, info = "") => {
  if (!ok) failed++;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : info);
};

for (const shape of [
  { id: "r", kind: "rect", center: [10, 5], w: 8, h: 4, rotation: 0.3 },
  { id: "r", kind: "polygon", center: [10, 5], radius: 4, sides: 5, angle: 0.2 },
  { id: "r", kind: "polygon", center: [-3, 2], radius: 6, sides: 6, angle: 0 },
] as SketchEntity[]) {
  for (const corner of ["k0", "k1", "k2"]) {
    const k = pointOf(shape, corner)!;
    const ln: SketchEntity = { id: "l", kind: "line", a: k, b: [k[0] + 10, k[1] + 7] };
    const cs: SketchConstraint[] = [{ id: "c", type: "coincident", pts: [{ e: "l", p: "a" }, { e: "r", p: corner }] }];
    const xf = mirrorXf([0, -3], [1, 20]);
    const was = [shape, ln];
    const now = was.map((e) => transformEntity(e, xf));
    const after = cornersRenamed(cs, was, now, xf);
    const err = constraintError(now, after);
    check(`${shape.kind} (${(shape as { sides?: number }).sides ?? 4} corners) mirrored: a line joined at ${corner} still joined there`, err < 1e-9, `error ${err}, now at ${after[0].pts?.[1].p}`);
  }
}
// Moved, not mirrored: names as they were.
{
  const shape = { id: "r", kind: "rect", center: [10, 5], w: 8, h: 4, rotation: 0.3 } as SketchEntity;
  const cs: SketchConstraint[] = [{ id: "c", type: "coincident", pts: [{ e: "l", p: "a" }, { e: "r", p: "k2" }] }];
  const xf = (p: [number, number]): [number, number] => [p[0] + 3, p[1] - 1];
  const after = cornersRenamed(cs, [shape], [transformEntity(shape, xf)], xf);
  check("moved: corner names kept", after[0].pts?.[1].p === "k2");
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
