// Run: npx tsx tests/freeformedges.test.ts
// Freeform cages that are broken or at their ends, as a damaged file or a slip of the finger could give: every
// point in one place, a point that is not a number, a face naming a point that is not there, no faces at all, a
// face given twice, a sheet thickened by nothing or by a kilometre, a mirror plane with no direction. Each is
// refused in words or makes a sound solid - never a crash, never a broken body. And one exact answer: a cube's
// cage with every edge creased is the cube.
import type { Feature } from "../src/doc/types";
import { boxCage, planeCage } from "../src/freeform/cage";
import { after, check, done, health, near, volume } from "./kit";

const sound = (s: any) => !!s && health(s).healthy;
const sane = (a: any) => (!!a.err && a.err.length > 3 && !/undefined|NaN|null|\[object|Cannot read|is not a function/.test(a.err)) || (!a.err && sound(a.body));
const ff = (cage: any, more: Record<string, unknown> = {}): Feature => ({ id: "F", name: "F", type: "freeform", cage, ...more }) as Feature;
const t0 = performance.now();

const cube = boxCage([20, 20, 20], 1);
{
  const a = await after([ff(cube)], "F");
  check("a cube's cage, one face a side: a sound rounded solid, smaller than the cube", !a.err && sound(a.body) && volume(a.body) < 8000 && volume(a.body) > 8000 * 0.3, `${volume(a.body)} ${a.errors}`);
  const edges = new Set<string>();
  for (const f of cube.faces) for (let i = 0; i < 4; i++) {
    const [p, q] = [f[i], f[(i + 1) % 4]].sort((x, y) => x - y);
    edges.add(`${p},${q}`);
  }
  const creases = [...edges].map((k) => k.split(",").map(Number) as [number, number]);
  const b = await after([ff({ ...cube, creases })], "F");
  check("...every edge creased: the cube itself, 8000", !b.err && sound(b.body) && near(volume(b.body), 8000, 1), `${volume(b.body)} ${b.errors}`);
}
{
  const point = { ...cube, verts: cube.verts.map(() => [0, 0, 0]) };
  const a = await after([ff(point)], "F");
  check("every point of the cage in one place: refused in words", !!a.err && sane(a), `${a.err} ${volume(a.body)}`);
  const flat = { ...cube, verts: cube.verts.map((v: number[]) => [v[0], v[1], 0]) };
  const f = await after([ff(flat)], "F");
  check("the cage squashed flat (all its points at one height): refused in words, or a sound solid", sane(f), `${f.err} ${volume(f.body)}`);
  const nan = { ...cube, verts: cube.verts.map((v: number[], i: number) => (i === 0 ? [NaN, v[1], v[2]] : v)) };
  const b = await after([ff(nan)], "F");
  check("a point that is not a number: refused in words", !!b.err && sane(b), `${b.err} ${volume(b.body)}`);
  const missing = { ...cube, faces: cube.faces.map((f: number[], i: number) => (i === 0 ? [f[0], f[1], f[2], 999] : f)) };
  const c = await after([ff(missing)], "F");
  check("a face naming a point that is not there: refused, saying so (it crashed inside first)", !!c.err && /not there/.test(c.err), `${c.err} ${volume(c.body)}`);
  const none = { verts: cube.verts, faces: [] };
  const d = await after([ff(none)], "F");
  check("a cage with no faces: refused in words", !!d.err && sane(d), `${d.err} ${volume(d.body)}`);
  const twice = { ...cube, faces: [...cube.faces, cube.faces[0]] };
  const e = await after([ff(twice)], "F");
  check("a face given twice: refused in words (it made a body that was not sound)", !!e.err && /twice/.test(e.err), `${e.err} ${volume(e.body)}`);
  const empty = await after([ff({ verts: [], faces: [] })], "F");
  check("an empty cage: refused in words", !!empty.err && sane(empty), empty.err);
  const badCrease = await after([ff({ ...cube, creases: [[0, 999]] })], "F");
  check("a crease between points that are not both there: ignored, or refused in words", sane(badCrease), `${badCrease.err} ${volume(badCrease.body)}`);
}
{
  const sheet = planeCage([40, 40], 2);
  for (const [what, more] of [
    ["thickness 0", { surface: true, thickness: 0 }],
    ["thickness below 0", { surface: true, thickness: -2 }],
    ["thickness a kilometre", { surface: true, thickness: 1e6 }],
    ["thickness not a number", { surface: true, thickness: NaN }],
    ["a mirror plane with no direction", { symmetry: { origin: [0, 0, 0], normal: [0, 0, 0] } }],
  ] as [string, Record<string, unknown>][]) {
    const a = await after([ff(sheet, more)], "F");
    check(`a sheet, ${what}: refused in words, or sound`, sane(a) || (!a.err && !!a.body), `${a.err} ${volume(a.body)}`);
  }
  const thick = await after([ff(sheet, { surface: true, thickness: 2, thickSide: "both" })], "F");
  check("a flat 40 x 40 sheet thickened 2 both ways: a slab of about 40 x 40 x 4 less its rounded rim", !thick.err && sound(thick.body) && volume(thick.body) > 1000 && volume(thick.body) <= 6400 + 1e-6, `${volume(thick.body)} ${thick.errors}`);
}
check("the whole file in reasonable time", performance.now() - t0 < 300000, `${((performance.now() - t0) / 1000).toFixed(0)} s`);
done();
