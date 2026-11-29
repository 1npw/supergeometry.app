// Run: npx tsx tests/usdzstress.test.ts
// USDZ export (for AR on an iPhone): the file unpacked and read - a scene that names each body's geometry, in
// metres, the files in it laid out as AR Quick Look needs (stored, not compressed, each starting on a 64-byte
// boundary); and what other bodies give: none, an empty one, one with a point that is not a number, names alike.
import { unzipSync } from "fflate";
import { usdz, type UsdzBody } from "../src/io/usdz";
import { check, done } from "./kit";

const said = async (f: () => Promise<unknown>) => {
  try {
    await f();
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};
// A 10 mm cube: 8 corners, 12 triangles.
const cube = (name: string, at = 0, color?: string): UsdzBody => {
  const p: number[] = [];
  for (const z of [0, 10]) for (const y of [0, 10]) for (const x of [0, 10]) p.push(x + at, y, z);
  const f = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
  return { name, positions: new Float32Array(p), indices: new Uint32Array(f), color };
};
/** The zip's own layout: each file's name, where its data starts, and how it is stored (0: as it is). */
function entries(bytes: Uint8Array) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: { name: string; data: number; method: number }[] = [];
  let at = 0;
  while (at + 30 <= bytes.length && dv.getUint32(at, true) === 0x04034b50) {
    const method = dv.getUint16(at + 8, true);
    const size = dv.getUint32(at + 18, true);
    const n = dv.getUint16(at + 26, true);
    const extra = dv.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + n));
    const data = at + 30 + n + extra;
    out.push({ name, data, method });
    at = data + size;
  }
  return out;
}

{
  const bytes = await usdz([cube("Bracket", 0, "#ff0000"), cube("Bracket", 20), cube("2nd part", 40), cube("Ünïcödé ⚙", 60)]);
  const files = unzipSync(bytes);
  const names = Object.keys(files);
  const main = names.find((n) => n.endsWith(".usda") && !n.includes("/"));
  check("a USDZ of four cubes: a scene file first, and a geometry file for each", !!main && names[0] === main && names.filter((n) => n.startsWith("geometries/")).length === 4, names);
  const scene = new TextDecoder().decode(files[main!]);
  const defs = [...scene.matchAll(/def Xform "([^"]+)"/g)].map((m) => m[1]);
  const ok = defs.every((d) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(d)) && new Set(defs).size === defs.length;
  check("... every name in it a valid one, none the same (two named Bracket, one starting with a digit, one in other letters)", ok, defs);
  const layout = entries(bytes);
  check("... each file stored as it is, its data on a 64-byte boundary (as AR Quick Look needs)", layout.length === names.length && layout.every((e) => e.method === 0 && e.data % 64 === 0), layout);
  // Millimetres to metres and Z up to Y up are in the root's transform: 0.001 on its diagonal.
  check("... sizes in metres: the root scaled by 0.001", /xformOp:transform = \(\s*\(0\.001,/.test(scene), scene.match(/xformOp:transform[^\n]*/g));
  check("... the red one's colour kept", /diffuseColor = \(1, 0, 0\)/.test(scene) || /\(1, 0, 0\)/.test(scene), scene.match(/diffuseColor = [^\n]*/g));
}
{
  const none = await said(() => usdz([]));
  check("no bodies at all: a file, or said in words (no crash)", none === "" || none.length > 3, none);
  const empty = await said(() => usdz([{ name: "Empty", positions: new Float32Array(0), indices: new Uint32Array(0) }]));
  check("a body with no triangles: a file, or said in words", empty === "" || !/undefined|reading/.test(empty), empty);
  const bad = cube("Bad");
  bad.positions[0] = NaN;
  const out = await usdz([bad]).catch((e) => e as Error);
  const text = out instanceof Error ? out.message : new TextDecoder().decode(Object.entries(unzipSync(out)).find(([n]) => n.startsWith("geometries/"))![1]);
  check("a point that is not a number: not written as NaN into the file (a file AR Quick Look would refuse)", !/NaN/.test(text), text.slice(0, 200));
  const big: UsdzBody[] = [];
  for (let i = 0; i < 300; i++) big.push(cube(`Part ${i}`, i * 15));
  const t0 = performance.now();
  const many = await usdz(big);
  check("300 bodies: one file, in reasonable time", many.length > 0 && performance.now() - t0 < 10000, `${many.length} bytes in ${(performance.now() - t0).toFixed(0)} ms`);
}
done();
