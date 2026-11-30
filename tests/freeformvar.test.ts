// Run: npx tsx tests/freeformvar.test.ts - a freeform's points moved by a variable typed into Edit Freeform's value
// box: changed, the variable moves them again by the difference - on the freeform itself and on an Edit Freeform step,
// through a later edit that keeps the list (and one that drops it), and not on a cage whose points and faces changed.
import { check, done, near } from "./kit";
import { debugBodies, regenerate } from "../src/kernel/engine";
import { resolveDoc } from "../src/doc/params";
import { applyFreeformEdits, cageKey } from "../src/doc/freeformEdits";
import { boxCage, type Cage } from "../src/freeform/cage";
import type { Feature, FreeformFeature, ProjectDoc, Vec3 } from "../src/doc/types";
import { Box3, Vector3 } from "three";

const S = 30;
const cage0 = boxCage([S, S, S], 2, [0, 0, S / 2]);
// The top middle point: the one the variable lifts.
const top = cage0.verts.findIndex((p) => near(p[2], S * 1.5) && near(p[0], 0) && near(p[1], 0));
check("the cage has a top middle point", top >= 0, top);
const lifted = (c: Cage, by: number): Cage => ({ faces: c.faces, verts: c.verts.map((p, i): Vec3 => (i === top ? [p[0], p[1], p[2] + by] : p)) });
const follow = (at: number, key = cageKey(cage0)) => [{ moves: [[top, 0, 0, 1]] as [number, number, number, number][], distance: at, at, key }];

/** The doc's variables worked out, then built: how high the body reaches. */
async function topOf(features: Feature[], lift: string): Promise<{ z: number; errors: string[] }> {
  const doc = { format: "super", version: 2, name: "t", features: JSON.parse(JSON.stringify(features)), variables: [{ name: "lift", expr: lift }], views: [], units: "mm", hidden: [], pins: [], names: {} } as unknown as ProjectDoc;
  const problems = resolveDoc(doc);
  const r = await regenerate(doc.features);
  const b = [...debugBodies().values()][0];
  const box = new Box3();
  if (b) {
    const bb = (b as any).boundingBox;
    box.set(new Vector3(...bb.bounds[0]), new Vector3(...bb.bounds[1]));
  }
  return { z: box.max.z, errors: [...problems, ...r.errors.map((e) => e.message)] };
}

// The freeform itself, its top point lifted 10 by "lift" (= 10 when kept).
const own: Feature = { id: "ff", name: "Freeform 01", type: "freeform", cage: lifted(cage0, 10), follow: follow(10), exprs: { "follow.0.distance": "lift" } } as unknown as Feature;
const z10 = await topOf([own], "10");
const z20 = await topOf([own], "20");
const z4 = await topOf([own], "4");
const plain = await topOf([{ id: "ff", name: "Freeform 01", type: "freeform", cage: lifted(cage0, 20) } as unknown as Feature], "0");
check("on the freeform: lift 10 to 20 lifts the top as a cage lifted 20 does", !z10.errors.length && !z20.errors.length && near(z20.z, plain.z, 1e-6) && z20.z > z10.z + 2, { z10, z20, plain });
check("…and lift 4 lowers it below where it was kept", !z4.errors.length && z4.z < z10.z - 1, { z4, z10 });

// On an Edit Freeform step.
const base: Feature = { id: "ff", name: "Freeform 01", type: "freeform", cage: cage0 } as unknown as Feature;
const e1: Feature = { id: "e1", name: "Edit Freeform 01", type: "freeformEdit", target: "ff", patch: { cage: lifted(cage0, 10), follow: follow(10) }, exprs: { "patch.follow.0.distance": "lift" } } as unknown as Feature;
const s10 = await topOf([base, e1], "10");
const s20 = await topOf([base, e1], "20");
check("on an Edit Freeform step: the same", !s20.errors.length && near(s20.z, plain.z, 1e-6) && near(s10.z, z10.z, 1e-6), { s10, s20 });

// A later edit that keeps the list (kept with lift at 15 - its cage has the point at 15) and moves another point.
const side = cage0.verts.findIndex((p) => near(p[0], S / 2) && near(p[1], 0) && near(p[2], S));
const c2: Cage = { faces: cage0.faces, verts: lifted(cage0, 15).verts.map((p, i): Vec3 => (i === side ? [p[0] + 6, p[1], p[2]] : p)) };
const e2: Feature = { id: "e2", name: "Edit Freeform 02", type: "freeformEdit", target: "ff", patch: { cage: c2, follow: follow(15) }, exprs: { "patch.follow.0.distance": "lift" } } as unknown as Feature;
const k15 = await topOf([base, e1, e2], "15");
const k25 = await topOf([base, e1, e2], "25");
const plain25 = await topOf([{ id: "ff", name: "Freeform 01", type: "freeform", cage: { faces: c2.faces, verts: c2.verts.map((p, i): Vec3 => (i === top ? [p[0], p[1], p[2] + 10] : p)) } } as unknown as Feature], "0");
check("a later edit keeping the list: moved once by the difference, not twice", !k25.errors.length && near(k25.z, plain25.z, 1e-6) && k25.z > k15.z + 2, { k15, k25, plain25 });

// A later edit that keeps no moves (an empty list): the variable no longer moves it.
const e3: Feature = { id: "e3", name: "Edit Freeform 03", type: "freeformEdit", target: "ff", patch: { cage: lifted(cage0, 10), follow: [] } } as unknown as Feature;
const d10 = await topOf([base, e1, e3], "10");
const d30 = await topOf([base, e1, e3], "30");
check("an edit that let the variable go: it moves nothing more", near(d10.z, d30.z, 1e-9), { d10, d30 });

// The cage's points changed since (another cage): the moves are left alone.
const other = boxCage([S, S, S], 3, [0, 0, S / 2]);
const stale: Feature = { id: "ff", name: "Freeform 01", type: "freeform", cage: other, follow: follow(10), exprs: { "follow.0.distance": "lift" } } as unknown as Feature;
const o10 = await topOf([stale], "10");
const o30 = await topOf([stale], "30");
check("moves made for another cage: left alone", !o30.errors.length && near(o10.z, o30.z, 1e-9), { o10, o30 });

// What Edit Freeform opens with: the cage as it is now, the moves kept at where the variable is.
const doc = { features: JSON.parse(JSON.stringify([base, e1])), variables: [{ name: "lift", expr: "18" }], units: "mm" } as unknown as ProjectDoc;
resolveDoc(doc);
const merged = applyFreeformEdits(doc.features).find((f) => f.id === "ff") as FreeformFeature;
check("Edit Freeform opens the cage as it is, its move kept at 18, the variable with it", near(merged.cage.verts[top][2], S * 1.5 + 18, 1e-9) && merged.follow?.[0].at === 18 && merged.exprs?.["follow.0.distance"] === "lift", { z: merged.cage.verts[top], follow: merged.follow, exprs: merged.exprs });
done();
