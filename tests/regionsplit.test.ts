// Run: npx tsx tests/regionsplit.test.ts
// A boss drawn on a block's top (a circle r 3, its disc picked), then a hole r 2 put in the top before it: the top's
// new outline cuts the boss's disc in a ring and a smaller disc. The boss is still the whole disc, standing over the
// hole - it came out a tube (the ring alone), with no word.
import { check, done, sketch, rect, circle, XY, volume } from "./kit";
import { regenerate, resetKernel, debugBodies, healthReport } from "../src/kernel/engine";
import { arrangement, regionRef } from "../src/sketch/regions";
import type { Feature } from "../src/doc/types";

const es = [rect("r", 0, 0, 40, 30)];
const base: Feature[] = [sketch("s", XY(), es), { id: "body", name: "b", type: "extrude", source: { kind: "profile", sketch: "s", regions: arrangement(es).regions.map(regionRef) }, distance: 10, mode: "new" } as Feature];
let r = await regenerate(base);
const top = r.bodies[0].faces.find((f) => f.normal[2] > 0.999)!;
const att = { body: "body", center: top.center, normal: top.normal, area: top.area, step: top.step, curve: top.curve };
// The hole: r 2, 4 deep, from the top.
const h = [circle("c1", 20, 15, 2)];
const hole: Feature[] = [{ ...sketch("k1", XY(10), h), attachedTo: att } as Feature, { id: "h", name: "hole", type: "extrude", source: { kind: "profile", sketch: "k1", regions: arrangement(h).regions.map(regionRef) }, distance: -4, mode: "auto", byDirection: true, target: "body" } as Feature];
// The boss: r 3, 3 high, its disc picked with the top's outline in the sketch (as the app has it).
const b = [circle("c2", 20, 15, 3)];
const bk = { ...sketch("k2", XY(10), b), attachedTo: att } as Feature;
r = await regenerate([...base, bk]);
const picked = arrangement([...b, ...(r.sketchBoundaries["k2"] ?? [])]).regions.filter((x) => x.area < 30);
const boss = { id: "boss", name: "boss", type: "extrude", source: { kind: "profile", sketch: "k2", regions: picked.map(regionRef) }, distance: 3, mode: "auto", byDirection: true, target: "body" } as Feature;

const block = 40 * 30 * 10;
const cyl = (rad: number, hgt: number) => Math.PI * rad * rad * hgt;
for (const [name, list, want] of [
  ["the boss alone", [...base, bk, boss], block + cyl(3, 3)],
  ["a hole put in before the boss: the boss whole, over the hole", [...base, ...hole, bk, boss], block - cyl(2, 4) + cyl(3, 3)],
] as [string, Feature[], number][]) {
  resetKernel();
  const got = await regenerate(list);
  const s = debugBodies().get("body")!;
  const v = volume(s);
  check(`${name}: ${want.toFixed(2)}`, !got.errors.length && healthReport("body", "body", s).solids === 1 && Math.abs(v - want) < 0.01, { v, errors: got.errors.map((e) => e.message) });
}
done();
