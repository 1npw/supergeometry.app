// Run: npx tsx tests/sketch3dname.test.ts - Body draw is called 3D Sketch now: a project saved before, opened, has its
// steps still named so by default renamed ("Body draw 03" -> "3D Sketch 03"), and the line in a sketch's own list too;
// a name typed by hand stays as it was.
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
      { id: "c", name: "Body draw", type: "bodyDraw", body: "b", sketch: "s" },
      { id: "d", name: "Handle outline", type: "bodyDraw", body: "b", sketch: "s" },
    ],
  }),
);
const names = doc.features.map((f) => f.name);
const log = (doc.features[0] as { log?: { op: string }[] }).log?.map((e) => e.op);
check("old default names become 3D Sketch, a typed one stays", JSON.stringify(names) === JSON.stringify(["Sketch 02", "3D Sketch 03", "3D Sketch", "Handle outline"]), names);
check("the sketch's own list says 3D Sketch", JSON.stringify(log) === JSON.stringify(["3D Sketch", "Line"]), log);
done();
