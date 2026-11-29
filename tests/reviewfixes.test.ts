// Run: npx tsx tests/reviewfixes.test.ts
// Two things put right on review: a step saved several times over is one step when the project is opened, and an
// outline moved in past where anything is left is nothing (not a few points crossed over each other).
import type { SketchEntity } from "../src/doc/types";
import { parseProject } from "../src/doc/store";
import { offsetEntity } from "../src/sketch/edit";
import { check, done } from "./kit";

{
  const sketch = { id: "s", name: "Sketch 01", type: "sketch", plane: { origin: [0, 0, 0], xDir: [1, 0, 0], normal: [0, 0, 1] }, entities: [] };
  const extrude = { id: "e", name: "Extrude 01", type: "extrude", source: { kind: "profile", sketch: "s", regions: [] }, distance: 80, mode: "auto" };
  const other = { id: "f", name: "Fillet 01", type: "fillet", edges: [], radius: 2 };
  const doc = parseProject(JSON.stringify({ format: "super", version: 2, name: "x", features: [sketch, extrude, extrude, extrude, other, extrude], variables: [], views: [], units: "mm", hidden: [], pins: [], names: {} }));
  check("a step saved four times: one step, where it first stood, the others as they were", doc.features.map((f) => f.id).join() === "s,e,f", doc.features.map((f) => f.id).join());
}
{
  const L = { id: "p", kind: "polyline", points: [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]], closed: true } as unknown as SketchEntity;
  const pts = (e: SketchEntity | null) => (e && e.kind === "polyline" ? e.points.map((p) => p.map((x) => +x.toFixed(6)).join(",")).join(" ") : "none");
  check("an L with arms 4 wide moved in 1: an L with arms 2 wide", pts(offsetEntity(L, -1)) === "1,1 9,1 9,3 3,3 3,9 1,9", pts(offsetEntity(L, -1)));
  check("...moved in 2.5 (more than half its arms): nothing", offsetEntity(L, -2.5) === null, pts(offsetEntity(L, -2.5)));
  check("...moved out 1: every point 1 or more from the L", pts(offsetEntity(L, 1)) === "-1,-1 11,-1 11,5 5,5 5,11 -1,11", pts(offsetEntity(L, 1)));
}
done();
