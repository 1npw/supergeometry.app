// Run: npx tsx tests/blends.test.ts - rounds and bevels on parts a little past a plain block (blendparts.ts).
//
// Found by trying a round and a bevel on every edge, and on every face's whole outline, of two dozen such parts, and
// then one on another at random; each cause put right in the engine and held here:
// - An edge ending on a round face's seam (a boss half over a plate's side; a shaft's flat): the kernel throws, or
//   hands back half the body. The seam is taken out of the way first (kernel/seam.ts).
// - Inside corners picked with outside ones (a face's outline with a boss's foot on it): done one after the other.
// - A round exactly a wall's thickness on its rim: refused on two sides of a tray, and on the other two it brought
//   the kernel down. A hair less is asked for.
// - An outline with one side running smoothly into a round made before: that side is left, the rest rounded.
// - An outline the kernel will not round at once though each edge takes it alone (one corner bevelled before,
//   smaller than the round): edge after edge.
// - A bevel on an edge that ends at a round made before: the kernel's own comes out with a gap; the app's exact cut
//   was not taken either (its check of which side is inside sat within the rounded body's slack).
// And the survey itself, on a dozen of the parts: every edge and every outline at 1 mm, round and bevel - nothing
// refused but what is smooth already, nothing unsound.
import { regenerate } from "../src/kernel/engine";
import type { Feature } from "../src/doc/types";
import { bodies, check, done, health, near } from "./kit";
import { PARTS } from "./blendparts";
import type { Shape3D } from "replicad";

type E = { mid: number[]; dir: number[]; length: number; start: number[]; end: number[]; type: string; seam?: boolean; steps?: string[]; curves?: string[] };
const d = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** A part built, and a way to try one more step on it. */
async function part(name: string, more: Feature[] = []) {
  const base = [...PARTS[name](), ...more];
  const r0: any = await regenerate(base);
  const b0 = r0.bodies[0];
  const id: string = b0.id;
  const shape = bodies().get(id) as Shape3D;
  const h0 = health(shape);
  const edges: E[] = b0.edges.filter((e: E) => !e.seam);
  const at = (p: number[]) => edges.find((e) => d(e.mid, p) < 0.02)!;
  const ref = (e: E) => ({ body: id, mid: e.mid, dir: e.dir, length: e.length, steps: e.steps, curves: e.curves });
  /** The edges round each face (those the result lists), by face. */
  const outlines = (): E[][] =>
    shape.faces.map((f) => {
      const es: E[] = [];
      for (const fe of f.edges) {
        const [a, b, m] = [fe.startPoint.toTuple(), fe.endPoint.toTuple(), fe.pointAt(0.5).toTuple()];
        const best = edges.filter((e) => (d(e.start, a) < 1e-5 && d(e.end, b) < 1e-5) || (d(e.start, b) < 1e-5 && d(e.end, a) < 1e-5)).sort((p, q) => d(p.mid, m) - d(q.mid, m))[0];
        if (best && !es.includes(best)) es.push(best);
      }
      return es;
    });
  const blend = async (type: "fillet" | "chamfer", es: E[], radius: number) => {
    const r: any = await regenerate([...base, { id: "X", name: "X", type, edges: es.map(ref), radius } as Feature]);
    const err: string | undefined = r.errors.find((e: any) => e.featureId === "X")?.message;
    const s = bodies().get(id) as Shape3D | undefined;
    const h = !err && s ? health(s) : null;
    const note: string = (r.notes ?? []).find((e: any) => e.featureId === "X")?.message ?? "";
    return { err, ok: !err && !!h?.healthy, dv: h ? h.volume - h0.volume : NaN, faces: h?.faces ?? 0, note };
  };
  return { id, base, edges, at, outlines, blend, h0, faces: b0.faces as { type: string; center: number[]; normal: number[] }[] };
}

// ---------------------------------------------------------------- the seam
{
  // The boss's seam is on its +x side, at the plate's side wall: every edge that ends there, against its twin on
  // the -x side (the part is the same either side of x = 30).
  const p = await part("bossedge");
  const pairs: [string, number[], number[]][] = [
    ["the upright edge where the boss meets the plate's side", [42, 0, 5], [18, 0, 5]],
    ["the plate's top edge beside the boss", [51, 0, 10], [9, 0, 10]],
    ["the plate's bottom edge beside the boss", [51, 0, 0], [9, 0, 0]],
  ];
  for (const [what, seamSide, other] of pairs)
    for (const type of ["fillet", "chamfer"] as const)
      for (const r of [0.5, 1, 2]) {
        const [a, b] = [await p.blend(type, [p.at(seamSide)], r), await p.blend(type, [p.at(other)], r)];
        check(`a boss half off a plate, ${what}, ${type} ${r}: as its twin away from the seam`, a.ok && b.ok && near(a.dv, b.dv, 1e-4) && a.faces === b.faces, { seam: a.err ?? a.dv, twin: b.err ?? b.dv, faces: [a.faces, b.faces] });
      }
  // The boss's foot on the plate (an arc from the far side round to the seam): a fill, the same either way round.
  for (const type of ["fillet", "chamfer"] as const) {
    const a = await p.blend(type, [p.at([30, 12, 10])], 1);
    const want = type === "fillet" ? (1 - Math.PI / 4) * Math.PI * 12.5 : 0.5 * Math.PI * 12.33;
    check(`... its foot on the plate, ${type} 1: a fill of about ${want.toFixed(1)}`, a.ok && a.dv > 0 && Math.abs(a.dv - want) < want * 0.1, a.err ?? a.dv);
  }
  // Everything at once.
  for (const type of ["fillet", "chamfer"] as const) {
    const a = await p.blend(type, p.edges, 0.5);
    check(`... every edge at once, ${type} 0.5`, a.ok, a.err ?? a.note);
  }
}

// ---------------------------------------------------------------- inside and outside corners together
{
  const p = await part("bossedge2");
  const top = p.outlines()[p.faces.findIndex((f) => f.type === "PLANE" && f.normal[2] > 0.99 && near(f.center[2], 10, 1e-6))];
  for (const r of [0.5, 1, 2]) {
    const c = await p.blend("chamfer", top, r);
    check(`a plate's top outline with a boss's foot in it, chamfer ${r}: bevelled`, c.ok, c.err ?? c.note);
  }
  const s = await part("shaft");
  const flat = s.outlines()[s.faces.findIndex((f) => f.type === "PLANE" && f.normal[0] > 0.99)];
  for (const type of ["fillet", "chamfer"] as const) {
    const a = await s.blend(type, flat, 0.5);
    check(`a shaft's flat, its whole outline (three outside edges, one inside), ${type} 0.5`, a.ok && flat.length === 4, a.err ?? a.note);
  }
}

// ---------------------------------------------------------------- exactly a wall's thickness
{
  const p = await part("tray");
  const rim: [string, number[]][] = [["front", [25, 0, 20]], ["right", [50, 20, 20]], ["back", [25, 40, 20]], ["left", [0, 20, 20]]];
  for (const type of ["fillet", "chamfer"] as const) {
    const got = [];
    for (const [, m] of rim) got.push(await p.blend(type, [p.at(m)], 2));
    // (Front as back, right as left: the tray is the same each way.)
    check(`a tray with walls 2 thick, each outer rim edge, ${type} 2 (the wall's whole thickness): all four, alike`, got.every((g) => g.ok) && near(got[0].dv, got[2].dv, 1e-3) && near(got[1].dv, got[3].dv, 1e-3) && got[0].dv < -40, got.map((g) => g.err ?? +g.dv.toFixed(3)));
  }
  const both = await p.blend("fillet", [p.at([25, 0, 20]), p.at([25, 2, 20])], 2);
  check("... both rims of one wall 2 each: refused, and why", !!both.err && /too narrow for both/.test(both.err), both.err ?? "done");
}

// ---------------------------------------------------------------- a smooth side in an outline
{
  const p = await part("prefillet");
  // A side wall between two rounded corners: its outline is the top and bottom edges, and two lines where it runs
  // smoothly into the rounds.
  const fi = p.faces.findIndex((f) => f.type === "PLANE" && f.normal[1] < -0.99);
  const outline = p.outlines()[fi];
  const sharp = outline.filter((e) => Math.abs(e.dir[2]) < 0.5);
  for (const type of ["fillet", "chamfer"] as const) {
    const [a, b] = [await p.blend(type, outline, 1), await p.blend(type, sharp, 1)];
    check(`a wall between two rounded corners, its whole outline, ${type} 1: the two edges with a corner, the smooth ones left - and said`, outline.length === 4 && sharp.length === 2 && a.ok && b.ok && near(a.dv, b.dv, 1e-6) && /smooth already/.test(a.note), { all: a.err ?? a.dv, sharp: b.err ?? b.dv, note: a.note });
  }
  const smooth = await p.blend("fillet", outline.filter((e) => Math.abs(e.dir[2]) > 0.5), 1);
  check("... the smooth ones alone: refused as smooth, not as too big", !!smooth.err && /smooth already/.test(smooth.err), smooth.err ?? "done");
}

// ---------------------------------------------------------------- an outline, edge after edge
{
  // A block with one upright corner bevelled 0.5, then its bottom's outline (but for the bevel's own short edge)
  // rounded 1.5: bigger than the bevel it runs into.
  const bevel = { id: "C0", name: "C0", type: "chamfer", edges: [{ body: "E", mid: [0, 0, 10], dir: [0, 0, 1], length: 20 }], radius: 0.5 } as Feature;
  const p = await part("pocket", [bevel]);
  const bottom = p.edges.filter((e) => near(e.mid[2], 0, 1e-6) && e.type === "LINE" && e.length > 1);
  const a = await p.blend("fillet", bottom, 1.5);
  check("a block with a corner bevelled 0.5, its bottom outline rounded 1.5: rounded", bottom.length === 4 && a.ok && a.dv < 0, a.err ?? a.note);
  for (const e of bottom) {
    const one = await p.blend("fillet", [e], 1.5);
    if (!one.ok) check("... each edge alone", false, one.err);
  }
}

// ---------------------------------------------------------------- a bevel that ends at a round made before
{
  // The boss's upright edge at the plate's side rounded 1, then the plate's top edge that now ends at that round:
  // the same on the seam's side as on the other.
  const round = (x: number) => ({ id: "R0", name: "R0", type: "fillet", edges: [{ body: "E", mid: [x, 0, 5], dir: [0, 0, 1], length: 10 }], radius: 1 }) as Feature;
  const [a, b] = [await part("bossedge", [round(42)]), await part("bossedge", [round(18)])];
  const top = (p: typeof a) => p.edges.filter((e) => e.type === "LINE" && near(e.mid[2], 10, 1e-6) && near(e.mid[1], 0, 1e-6));
  const [ea, eb] = [top(a).find((e) => e.mid[0] > 30 && e.length < 17.5)!, top(b).find((e) => e.mid[0] < 30 && e.length < 17.5)!];
  for (const type of ["fillet", "chamfer"] as const)
    for (const r of [0.5, 1, 1.5]) {
      const [x, y] = [await a.blend(type, [ea], r), await b.blend(type, [eb], r)];
      check(`a plate's top edge ending at a round of 1 beside the boss, ${type} ${r}: done, the same either side`, !!ea && !!eb && x.ok && y.ok && Math.abs(x.dv - y.dv) < 0.02 * Math.abs(y.dv) + 1e-3, { seam: x.err ?? x.dv, twin: y.err ?? y.dv, note: x.note.slice(0, 50) });
    }
}

// ---------------------------------------------------------------- the survey
{
  let tried = 0;
  for (const name of ["boss", "bossedge", "pocket", "bracket", "tee", "wedge", "shaft", "prechamfer", "dome", "slopeboss", "slot", "step", "ball", "cross"]) {
    const p = await part(name);
    const groups = [...p.edges.map((e) => [e]), ...p.outlines().filter((o) => o.length > 1)];
    const bad: string[] = [];
    for (const type of ["fillet", "chamfer"] as const)
      for (const g of groups) {
        tried++;
        const a = await p.blend(type, g, 1);
        if (!a.ok && !/smooth already/.test(a.err ?? "")) bad.push(`${type} x${g.length} at ${g[0].mid.map((v) => +v.toFixed(1))}: ${a.err ?? "not sound"}`);
      }
    check(`${name}: a round and a bevel of 1 on each of its ${p.edges.length} edges and each face's outline`, bad.length === 0, bad.slice(0, 4));
  }
  console.log(`(${tried} rounds and bevels tried)`);
}

done();
