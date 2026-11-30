// Run: npx tsx tests/freeformreopen.test.ts - a gimbal action in an Edit Freeform's list opened again: when it can be
// (it kept how it was done; nothing after it changed the cage's points but gimbal actions), the points taken back to
// just after it, and a change carried into later edits of the same freeform.
import { check, done } from "./kit";
import { boxCage } from "../src/freeform/cage";
import { carryChange, cageKey, pointsAfter, reopenWhyNot } from "../src/doc/freeformEdits";
import type { Feature, FreeformAction, FreeformLog, Vec3 } from "../src/doc/types";

const box = boxCage([20, 20, 20], 1, [0, 0, 10]);
const key = cageKey(box);
const g = (kind: FreeformAction["kind"]): FreeformAction => ({ kind, part: { kind: "axis", i: 0 }, picks: [{ kind: "vert", i: 0 }], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], center: [0, 0, 0], d: [0, 0, 0], ang: 0, k: [1, 1, 1] });
// The cage as kept after three actions: point 0 moved 1 then 2 more in x; point 1 moved 5 in z.
const p0 = box.verts[0];
const p1 = box.verts[1];
const kept: Vec3[] = box.verts.map((v) => [...v] as Vec3);
kept[0] = [p0[0] + 3, p0[1], p0[2]];
kept[1] = [p1[0], p1[1], p1[2] + 5];
const log: FreeformLog = [
  { op: "Move point", n: 1, key, g: g("move"), pre: [[0, p0[0], p0[1], p0[2]]] },
  { op: "Sharp edge", n: 1 },
  { op: "Move point", n: 1, key, g: g("move"), pre: [[0, p0[0] + 1, p0[1], p0[2]]] },
  { op: "Scale point", n: 1, key, g: g("scale"), pre: [[1, p1[0], p1[1], p1[2]]] },
];
const ff = { id: "ff", name: "Freeform 01", type: "freeform", cage: box } as unknown as Feature;
const edit = { id: "e1", name: "Edit Freeform 01", type: "freeformEdit", target: "ff", patch: { cage: { ...box, verts: kept } }, log } as unknown as Feature;
const later = { id: "e2", name: "Edit Freeform 02", type: "freeformEdit", target: "ff", patch: { cage: { ...box, verts: kept.map((v) => [v[0], v[1] + 10, v[2]] as Vec3) } }, log: [] } as unknown as Feature;
const features = [ff, edit, later];

// Taken back.
const at0 = pointsAfter(kept, log, 0);
check("just after the first: point 0 moved 1 (the second move taken back), point 1 where it began", at0[0][0] === p0[0] + 1 && at0[1][2] === p1[2], [at0[0], at0[1]]);
const at2 = pointsAfter(kept, log, 2);
check("just after the third: point 0 moved 3, point 1 back where it began", at2[0][0] === p0[0] + 3 && at2[1][2] === p1[2]);
const at3 = pointsAfter(kept, log, 3);
check("at the last: as kept", at3.every((v, i) => v.every((x, k) => x === kept[i][k])));

// When it can be opened again.
check("a gimbal action with only gimbal actions and a sharp edge after it: it can", reopenWhyNot(features, "e1", 0) === null, reopenWhyNot(features, "e1", 0));
check("not a gimbal action: refused", !!reopenWhyNot(features, "e1", 1));
const old = structuredClone(features);
(old[1] as unknown as { log: FreeformLog }).log.splice(2, 0, { op: "Add detail", n: 1 });
check("Add detail after it: refused, saying so", /Add detail/.test(reopenWhyNot(old, "e1", 0) ?? ""), reopenWhyNot(old, "e1", 0));
const made = structuredClone(features);
delete (made[1] as unknown as { log: FreeformLog }).log[0].g;
check("made before actions kept how they were done: refused", /before changes kept/.test(reopenWhyNot(made, "e1", 0) ?? ""));
const vary = structuredClone(features);
(vary[1] as unknown as { log: FreeformLog }).log[0].expr = "w";
check("following a variable: refused, naming it", /variable \(w\)/.test(reopenWhyNot(vary, "e1", 0) ?? ""));
const finer = structuredClone(features);
(finer[2] as unknown as { patch: { cage: { verts: Vec3[] } } }).patch.cage.verts.push([0, 0, 0]);
check("a later edit with other points: refused, naming it", /Edit Freeform 02/.test(reopenWhyNot(finer, "e1", 0) ?? ""), reopenWhyNot(finer, "e1", 0));

// The change carried into the later edit.
const after = kept.map((v) => [...v] as Vec3);
after[0] = [after[0][0] + 4, after[0][1], after[0][2]];
const carried = structuredClone(features);
carryChange(carried, "e1", kept, after);
const lv = (carried[2] as unknown as { patch: { cage: { verts: Vec3[] } } }).patch.cage.verts;
check("the later edit's point 0 moved 4 too, the rest as they were", lv[0][0] === kept[0][0] + 4 && lv[0][1] === kept[0][1] + 10 && lv[1][2] === kept[1][2], [lv[0], lv[1]]);
const ev = (carried[1] as unknown as { patch: { cage: { verts: Vec3[] } } }).patch.cage.verts;
check("the step itself is left to its tool", ev[0][0] === kept[0][0]);
// A later edit's own actions: where their points were before each moved as much too (or opened again there, they
// would be taken back to the old places).
const withLog = structuredClone(features);
(withLog[2] as unknown as { log: FreeformLog }).log = [{ op: "Move point", n: 1, key, g: g("move"), pre: [[0, kept[0][0], kept[0][1] + 10, kept[0][2]]] }];
carryChange(withLog, "e1", kept, after);
const pre = (withLog[2] as unknown as { log: FreeformLog }).log[0].pre![0];
check("a later edit's action: its point's place before it moved 4 too", pre[1] === kept[0][0] + 4 && pre[2] === kept[0][1] + 10, pre);
done();
