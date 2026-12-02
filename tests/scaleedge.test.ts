// Run: npx tsx tests/scaleedge.test.ts - Scale Edge: a straight edge made longer or shorter about its middle, along
// its own line only; the faces at its ends turn to follow.
import opencascade from "replicad-opencascadejs";
import { setOC } from "replicad";
import type { Feature, PlaneDef } from "../src/doc/types";
import { regenerate } from "../src/kernel/engine";
import { arrangement, regionRef } from "../src/sketch/regions";
import { meshVolume } from "../src/tools/changeOutline";

setOC(await (opencascade as unknown as () => Promise<any>)());

const XY: PlaneDef = { origin: [0, 0, 0], xDir: [1, 0, 0], normal: [0, 0, 1] };
const rect = [{ id: "r", kind: "rect", center: [0, 0], w: 40, h: 20, rotation: 0 }];
const circle = [{ id: "c", kind: "circle", center: [0, 0], radius: 10 }];
const regions = (entities: any[]) => arrangement(entities).regions.map(regionRef);
// A block 40 x 20 x 10: x -20..20, y -10..10, z 0..10.
const block: Feature[] = [
  { id: "s1", name: "s1", type: "sketch", plane: XY, entities: rect } as Feature,
  { id: "e1", name: "Extrude", type: "extrude", source: { kind: "profile", sketch: "s1", regions: regions(rect) }, distance: 10, mode: "auto" } as Feature,
];
// Its top edge at x = 20, running along Y, 20 long.
const edge = { body: "e1", mid: [20, 0, 10] as [number, number, number], dir: [0, 1, 0] as [number, number, number], length: 20 };
const scaled = (k: number): Feature[] => [...block, { id: "se", name: "Scale Edge", type: "moveFace", edge, translate: [0, 0, 0], scale: k } as Feature];

let failed = 0;
const check = (name: string, ok: boolean, more = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${more ? ` - ${more}` : ""}`);
};
const corners = (pos: ArrayLike<number>): [number, number, number][] => {
  const out: [number, number, number][] = [];
  for (let i = 0; i < pos.length; i += 3) out.push([pos[i], pos[i + 1], pos[i + 2]]);
  return out;
};
const has = (pts: [number, number, number][], p: [number, number, number]) => pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-6);

{
  const r = await regenerate(scaled(0.5));
  const b = r.bodies[0];
  const pts = corners(b.positions);
  check("half: no error", !r.errors.length, r.errors.map((e) => e.message).join("; "));
  check("half: the edge's ends are at y = +-5", has(pts, [20, 5, 10]) && has(pts, [20, -5, 10]));
  check("half: its old ends are gone", !has(pts, [20, 10, 10]) && !has(pts, [20, -10, 10]));
  check("half: the corners under it stay", has(pts, [20, 10, 0]) && has(pts, [20, -10, 0]));
  check("half: the far top corners stay", has(pts, [-20, 10, 10]) && has(pts, [-20, -10, 10]));
  // (Only along its own line: no point of the body has left the block's height or its length.)
  check("half: nothing moved off the edge's own line", pts.every((q) => q[2] > -1e-6 && q[2] < 10 + 1e-6 && Math.abs(q[0]) < 20 + 1e-6));
  const v = meshVolume(b);
  check("half: the body is smaller, and still a solid", v > 0 && v < 8000 - 1, `volume ${v.toFixed(1)}`);
}
{
  const r = await regenerate(scaled(1.5));
  const b = r.bodies[0];
  const pts = corners(b.positions);
  check("longer: no error", !r.errors.length, r.errors.map((e) => e.message).join("; "));
  check("longer: the edge's ends are at y = +-15", has(pts, [20, 15, 10]) && has(pts, [20, -15, 10]));
  check("longer: the body is bigger", meshVolume(b) > 8000 + 1, `volume ${meshVolume(b).toFixed(1)}`);
}
{
  const r = await regenerate(scaled(1));
  check("scale 1: the block as it was", !r.errors.length && Math.abs(meshVolume(r.bodies[0]) - 8000) < 1e-3);
}
{
  const r = await regenerate(scaled(0));
  check("scale 0: refused in words", r.errors.some((e) => /more than 0/.test(e.message)), r.errors.map((e) => e.message).join("; "));
}
{
  // A drum's rim is no straight edge: said so.
  const drum: Feature[] = [
    { id: "s1", name: "s1", type: "sketch", plane: XY, entities: circle } as Feature,
    { id: "e1", name: "Extrude", type: "extrude", source: { kind: "profile", sketch: "s1", regions: regions(circle) }, distance: 10, mode: "auto" } as Feature,
    { id: "se", name: "Scale Edge", type: "moveFace", edge: { body: "e1", mid: [-10, 0, 10], dir: [0, 1, 0], length: 62.83 }, translate: [0, 0, 0], scale: 0.5 } as Feature,
  ];
  const r = await regenerate(drum);
  check("a round edge: refused in words", r.errors.some((e) => /straight/.test(e.message)), r.errors.map((e) => e.message).join("; "));
}
console.log(failed ? `${failed} FAILED` : "all 13 passed");
process.exit(failed ? 1 : 0);
