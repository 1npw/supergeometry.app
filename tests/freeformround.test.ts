// Run: npx tsx tests/freeformround.test.ts - an open freeform given a thickness with its edge rounded over (as Edit
// Freeform draws it): one sound closed solid, the cage closed the thickness thick and smoothed, its volume near the
// square one's (the wall kept its thickness), each way the thickness goes; with the edge left square, as before.
import { check, done } from "./kit";
import { debugBodies, regenerate } from "../src/kernel/engine";
import { boxCage, deleteFaces } from "../src/freeform/cage";
import { shapeValid } from "../src/kernel/engine";
import { measureVolume, type Shape3D } from "replicad";
import type { Feature } from "../src/doc/types";

const S = 40;
const box = boxCage([S, S, S], 2, [0, 0, S / 2]);
// The top's faces taken out: a cup.
const top = box.faces.map((f, i) => i).filter((i) => box.faces[i].every((v) => box.verts[v][2] > S * 0.99));
const cup = deleteFaces(box, top);
check("a cup: the box with its top faces taken out", top.length > 0 && cup.faces.length === box.faces.length - top.length, top.length);

const T = 3;
for (const side of ["up", "down", "both"] as const) {
  const res: Record<string, { faces: number; vol: number; ok: boolean; err: string[]; notes: string[] }> = {};
  for (const round of [false, true]) {
    const f = { id: "ff", name: "Freeform 01", type: "freeform", cage: cup, thickness: T, thickSide: side, thickRound: round } as unknown as Feature;
    const r = await regenerate([f]);
    const b = debugBodies().get("ff") as Shape3D | undefined;
    res[round ? "round" : "square"] = { faces: b?.faces.length ?? 0, vol: b ? measureVolume(b) : 0, ok: !!b && shapeValid(b), err: r.errors.map((e) => e.message), notes: (r.notes ?? []).map((n) => n.message) };
  }
  const sq = res.square;
  const rd = res.round;
  check(`${side}: square edge - one sound solid, as before`, sq.ok && !sq.err.length && sq.vol > 0, sq);
  // (Rolled over: the cage made closed and smoothed - finer, so more faces - and a little less than the square one: the
  // lips' corners rolled off, the wall a little thinner where it curves. Not much less: it kept its thickness.)
  check(`${side}: round edge - one sound closed solid, near the square one's volume`, rd.ok && !rd.err.length && rd.faces > sq.faces && rd.vol < sq.vol && rd.vol > sq.vol * 0.9, { sq, rd, ratio: rd.vol / sq.vol });
}
done();
