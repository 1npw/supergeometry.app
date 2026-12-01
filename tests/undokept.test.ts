// Run: npx tsx tests/undokept.test.ts [fixture] - Undo and Redo put back a version of the project built before: its
// steps are found as they were built, none built again. A project built, its first extrude made 1 longer (every
// step after it built again), the change undone (none built), redone (none), and undone twice back to a version two
// edits ago (none). The bodies come out as they were each time (the same volumes).
import { check, done, health } from "./kit";
import { readFileSync } from "node:fs";
import { debugBodies, rebuildStats, regenerate } from "../src/kernel/engine";
import type { Feature } from "../src/doc/types";

const name = process.argv[2] ?? "soapdish-hand";
const j = JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
const A: Feature[] = Array.isArray(j) ? j : (j.doc?.features ?? j.features);
const longer = (fs: Feature[], by: number): Feature[] => {
  const out = structuredClone(fs);
  const k = out.findIndex((f) => f.type === "extrude");
  (out[k] as { distance: number }).distance += by;
  return out;
};
const B = longer(A, 1);
const C = longer(A, 2);
const volumes = () => [...debugBodies().values()].map((b) => +health(b).volume.toFixed(6)).join(",");
const build = async (fs: Feature[]) => {
  const t = performance.now();
  const r = await regenerate(structuredClone(fs), true);
  return { ms: Math.round(performance.now() - t), ran: rebuildStats.ran, kept: rebuildStats.kept, errors: r.errors.length, v: volumes() };
};

const a = await build(A);
const b = await build(B);
check("an early extrude made longer: the steps after it built again", b.ran > 1 && b.errors === 0, b);
const undo = await build(A);
check("undone: every step as it was built, none again - the same bodies", undo.ran === 0 && undo.v === a.v, { ...undo, was: a.v });
const redo = await build(B);
check("redone: none built again, the same bodies", redo.ran === 0 && redo.v === b.v, { ...redo, was: b.v });
const c = await build(C);
check("changed again: built", c.ran > 1, c);
const back = await build(A);
check("undone twice, to two edits ago: none built again", back.ran === 0 && back.v === a.v, back);
done();
