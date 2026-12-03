// Run: npx tsx tests/capedge.test.ts
// A rounding or bevel on an edge of an extrusion's far end stays on that end when an earlier step changes: an end is
// named with the sketch curve nearest its middle, and which curve that is changes with the sketch's proportions (a
// block made wider and taller) or a cut across the end. The rounding went to the bottom edge, with no word.
import { check, done, profile, rect, sketch, XY } from "./kit";
import { regenerate, resetKernel } from "../src/kernel/engine";
import type { Feature } from "../src/doc/types";

const block = (L: number, W: number, H: number, slotY0: number | null = null): Feature[] => {
  const es = [rect("r", 0, 0, L, W)];
  const out: Feature[] = [sketch("s", XY(), es), { id: "body", name: "b", type: "extrude", source: profile("s", es), distance: H, mode: "new" } as Feature];
  if (slotY0 !== null) {
    const es2 = [rect("slr", 18, slotY0, 22, W + 1)];
    out.push(sketch("sls", XY(H), es2), { id: "sl", name: "slot", type: "extrude", source: profile("sls", es2), distance: -5, mode: "cut", target: "body" } as Feature);
  }
  return out;
};

for (const kind of ["fillet", "chamfer"]) {
  // Picked on a 40 x 30 x 20 block: the top front edge.
  resetKernel();
  const r = await regenerate(block(40, 30, 20));
  const e = r.bodies[0].edges.find((x) => x.type === "LINE" && Math.abs(x.mid[2] - 20) < 1e-6 && Math.abs(x.mid[1]) < 1e-6)!;
  const step = { id: "ch", name: "ch", type: kind, edges: [{ body: "body", mid: e.mid, dir: e.dir, length: e.length, steps: e.steps, curves: e.curves }], radius: 2 } as Feature;
  for (const [L, W, H, slot] of [[40, 30, 20, null], [40, 50, 60, null], [40, 50, 60, 5], [40, 30, 20, -1]] as const) {
    resetKernel();
    const got = await regenerate([...block(L, W, H, slot), step]);
    const made = got.bodies[0].faces.filter((f) => f.step === "ch").map((f) => f.center);
    check(`${kind} of the top front edge, block made ${L} x ${W} x ${H}${slot === null ? "" : ` with a slot from y ${slot}`}: still at the top`, !got.errors.length && made.length >= 1 && made.every((c) => c[2] > H - 3 && c[1] < 3), { errors: got.errors.map((x) => x.message), made });
  }
}
done();
