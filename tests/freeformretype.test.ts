// Run: npx tsx tests/freeformretype.test.ts - a move in an Edit Freeform's list typed again from History: its points
// move by the difference in that step and in the edits after it; typed with a variable it follows it from then on
// (and typed as a number again, no more); refused, with nothing changed, where a later edit changed the cage's points.
import { check, done, near } from "./kit";
import { debugBodies, regenerate } from "../src/kernel/engine";
import { resolveDoc } from "../src/doc/params";
import { cageKey, retypeMove } from "../src/doc/freeformEdits";
import { boxCage, refineCage, type Cage } from "../src/freeform/cage";
import type { Feature, FreeformEditFeature, ProjectDoc, Vec3 } from "../src/doc/types";

const S = 30;
const cage0 = boxCage([S, S, S], 2, [0, 0, S / 2]);
const top = cage0.verts.findIndex((p) => near(p[2], S * 1.5) && near(p[0], 0) && near(p[1], 0));
const side = cage0.verts.findIndex((p) => near(p[0], S / 2) && near(p[1], 0) && near(p[2], S));
const lifted = (c: Cage, i: number, by: Vec3): Cage => ({ faces: c.faces, verts: c.verts.map((p, k): Vec3 => (k === i ? [p[0] + by[0], p[1] + by[1], p[2] + by[2]] : p)) });
const key = cageKey(cage0);

/** The top lifted 5 by a move in the first edit (its line in the list), the side pushed 4 by a second edit. */
function project(): Feature[] {
  const c1 = lifted(cage0, top, [0, 0, 5]);
  const c2 = lifted(c1, side, [4, 0, 0]);
  return [
    { id: "ff", name: "Freeform 01", type: "freeform", cage: cage0 },
    { id: "e1", name: "Edit Freeform 01", type: "freeformEdit", target: "ff", patch: { cage: c1 }, log: [{ op: "Move point", n: 1, d: 5, moves: [[top, 0, 0, 1]], key }] },
    { id: "e2", name: "Edit Freeform 02", type: "freeformEdit", target: "ff", patch: { cage: c2 }, log: [{ op: "Move point", n: 1, d: 4, moves: [[side, 1, 0, 0]], key }] },
  ] as unknown as Feature[];
}
const topOf = (fs: Feature[], id: string) => ((fs.find((f) => f.id === id) as FreeformEditFeature).patch.cage!.verts[top][2]);

async function heightOf(fs: Feature[], lift = "0"): Promise<number> {
  const doc = { format: "super", version: 2, name: "t", features: JSON.parse(JSON.stringify(fs)), variables: [{ name: "lift", expr: lift }], views: [], units: "mm", hidden: [], pins: [], names: {} } as unknown as ProjectDoc;
  resolveDoc(doc);
  await regenerate(doc.features);
  const b = [...debugBodies().values()][0] as any;
  return b.boundingBox.bounds[1][2];
}

// A number: the top 5 → 9 in the first edit and in the second, which keeps its own move.
{
  const fs = project();
  const h5 = await heightOf(fs);
  const why = retypeMove(fs, "e1", 0, 9);
  const e1 = fs.find((f) => f.id === "e1") as FreeformEditFeature;
  const e2 = fs.find((f) => f.id === "e2") as FreeformEditFeature;
  const h9 = await heightOf(fs);
  check("typed 9 for 5: the top 4 higher in the edit and in the one after it, which keeps its own move", why === null && near(topOf(fs, "e1"), S * 1.5 + 9) && near(topOf(fs, "e2"), S * 1.5 + 9) && near(e2.patch.cage!.verts[side][0], S / 2 + 4) && e1.log![0].d === 9 && h9 > h5 + 1, { why, top1: topOf(fs, "e1"), top2: topOf(fs, "e2"), h5, h9 });
}

// A variable: the move follows it; a number again: it no longer does.
{
  const fs = project();
  const why = retypeMove(fs, "e1", 0, 7, "lift");
  const e1 = fs.find((f) => f.id === "e1") as FreeformEditFeature;
  const holder = fs.find((f) => f.id === "ff") as any;
  const h7 = await heightOf(fs, "7");
  const h12 = await heightOf(fs, "12");
  check("typed with a variable (lift = 7): the move follows it - lift 12 lifts the top", why === null && e1.log![0].expr === "lift" && !!e1.log![0].fid && holder.follow?.length === 1 && holder.exprs?.["follow.0.distance"] === "lift" && h12 > h7 + 1, { why, log: e1.log, follow: holder.follow, exprs: holder.exprs, h7, h12 });
  const why2 = retypeMove(fs, "e1", 0, 7);
  const h7b = await heightOf(fs, "12");
  check("typed as a number again: the variable is let go - lift 12 moves nothing", why2 === null && !e1.log![0].expr && !holder.follow?.length && !holder.exprs?.["follow.0.distance"] && near(h7b, h7, 1e-6), { why2, follow: holder.follow, exprs: holder.exprs, h7, h7b });
}

// A later edit changed the cage's points (Add detail): refused, nothing changed.
{
  const fs = project();
  const e2 = fs.find((f) => f.id === "e2") as FreeformEditFeature;
  e2.patch.cage = refineCage(e2.patch.cage!);
  const before = JSON.stringify(fs);
  const why = retypeMove(JSON.parse(before), "e1", 0, 9);
  check("a later Add detail: refused in words, nothing changed", !!why && /changed after this move/.test(why) && JSON.stringify(fs) === before, why);
}
done();
