// Run: npx tsx tests/offsetedgechain.test.ts - Offset Edge, Chain: no edge tapped, the face's whole outline brought in
// (the sketch's outline offset, made again from the face as it is). The point it goes by is on the face's outer
// outline - not on a hole in it - and the outline brought in 2 on a block's 40 x 30 top is a 36 x 26 loop; on a top
// with a round hole, still the outer one.
import { check, done, near, XY } from "./kit";
import { regenerate } from "../src/kernel/engine";
import type { BodyMesh } from "../src/kernel/protocol";
import { faceOutlinePoint } from "../src/tools/offsetEdgeGeom";
import { entityPolylines } from "../src/sketch/curves";
import { len, sub, toWorld } from "../src/geom";
import type { Feature, Vec3 } from "../src/doc/types";

const box = (holes: unknown[] = []): Feature[] => [
  { id: "sk", name: "Sketch 01", type: "sketch", plane: XY(), entities: [{ id: "r", kind: "rect", center: [20, 15], w: 40, h: 30, rotation: 0 }, ...holes] } as Feature,
  { id: "body", name: "Extrude 01", type: "extrude", source: { kind: "profile", sketch: "sk", regions: [{ c: [20, 15], a: 1200 - (holes.length ? Math.PI * 16 : 0) }] }, distance: 20, mode: "auto" } as Feature,
];
const top = (b: BodyMesh) => b.faces.findIndex((f) => f.type === "PLANE" && len(sub(f.normal, [0, 0, 1])) < 1e-6);
const length = (pts: [number, number][]) => pts.reduce((L, p, i) => (i ? L + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

for (const [name, holes] of [["a plain top", []], ["a top with a round hole", [{ id: "h", kind: "circle", center: [12, 15], radius: 4 }]]] as const) {
  const r = await regenerate(box(holes as unknown[]));
  const b = r.bodies[0];
  const f = top(b);
  const plane = b.faces[f].plane!;
  const at = faceOutlinePoint(b, f, plane);
  const w = at ? toWorld(plane, at) : null;
  // On the 40 x 30 rectangle's outline (x 0 or 40, or y 0 or 30), at the top.
  const onOuter = !!w && near(w[2], 20, 1e-6) && Math.min(Math.abs(w[0]), Math.abs(w[0] - 40), Math.abs(w[1]), Math.abs(w[1] - 30)) < 1e-4;
  check(`${name}: the point is on the face's outer outline`, onOuter, JSON.stringify(w));
  // The sketch Chain makes: on the top, its outline brought in 2.
  const sketch = { id: "oe", name: "Offset Edge 01", type: "sketch", plane, attachedTo: { body: "body", center: b.faces[f].center, normal: b.faces[f].normal, area: b.faces[f].area, ...(b.faces[f].step ? { step: b.faces[f].step } : {}), ...(b.faces[f].curve ? { curve: b.faces[f].curve } : {}) }, entities: [], outlineOffsets: [{ id: "chain", distance: -2, at: at! }] } as Feature;
  const r2 = await regenerate([...box(holes as unknown[]), sketch]);
  const made = (r2.sketchBoundaries["oe"] ?? []).filter((e) => e.id.startsWith("lnk-chain-"));
  const L = made.reduce((s, e) => s + entityPolylines(e).reduce((t, pl) => t + length(pl as [number, number][]), 0), 0);
  check(`${name}: brought in 2, the outline is a 36 x 26 loop`, !r2.errors.length && near(L, 2 * (36 + 26), 1e-6), JSON.stringify({ errors: r2.errors, curves: made.length, L }));
}
void ([] as Vec3[]);
done();
