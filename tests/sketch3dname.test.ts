// Run: npx tsx tests/sketch3dname.test.ts - A project saved while 3D Sketch cut the body's faces (its steps "Body
// draw 03", "3D Sketch 04") and Raise / Sink was there, opened: those steps are taken out (3D Sketch leaves the body as
// it is now; Raise / Sink is gone), the rest kept, and the line in a sketch's own list that said Body draw says 3D Sketch.
import { check, done } from "./kit";
import { parseProject } from "../src/doc/store";

const doc = parseProject(
  JSON.stringify({
    format: "super",
    version: 2,
    name: "x",
    features: [
      { id: "s", name: "Sketch 02", type: "sketch", plane: { origin: [0, 0, 0], normal: [0, 0, 1], xDir: [1, 0, 0] }, entities: [], log: [{ op: "Body draw", n: 3 }, { op: "Line", n: 1 }] },
      { id: "a", name: "Body draw 03", type: "bodyDraw", body: "b", sketch: "s" },
      { id: "c", name: "3D Sketch 04", type: "bodyDraw", body: "b", sketch: "s" },
      { id: "r", name: "Raise 01", type: "raise", body: "b", faces: [], distance: -1 },
      { id: "e", name: "Extrude 02", type: "extrude", source: { kind: "profile", sketch: "s", regions: [] }, distance: 5, mode: "new" },
    ],
  }),
);
const names = doc.features.map((f) => f.name);
const log = (doc.features[0] as { log?: { op: string }[] }).log?.map((e) => e.op);
check("the cut and raise steps taken out, the rest kept", JSON.stringify(names) === JSON.stringify(["Sketch 02", "Extrude 02"]), names);
check("the sketch's own list says 3D Sketch", JSON.stringify(log) === JSON.stringify(["3D Sketch", "Line"]), log);
done();
