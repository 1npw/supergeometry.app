// Run: npx tsx tests/fcbrepstress.test.ts
// BRep files and FreeCAD documents that are damaged, empty, odd or big, as files from the wild are: cut short half
// way, nothing in them, a zip that is not one, a document naming a shape that is not there, a shape that is only a
// line or a sheet, two solids in one file, a label in other letters. Each comes in as a sound body or is refused in
// words - never a crash, never words from inside the program.
import { zipSync } from "fflate";
import { getOC } from "replicad";
import type { Feature } from "../src/doc/types";
import { readFcstd } from "../src/io/moreFormats";
import { after, block, bodies, check, done, health, volume } from "./kit";

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
const text = (s: string) => new TextEncoder().encode(s);
const words = (m: string) => m.length > 3 && !/undefined|NaN|null|\[object|Cannot read|is not a function|DataView|bounds|RangeError|Offset/i.test(m);
const said = async (f: () => Promise<unknown>) => {
  try {
    await f();
    return "";
  } catch (e) {
    return (e as Error).message;
  }
};
const imp = (id: string, data: Uint8Array): Feature => ({ id, name: `${id}.brep`, type: "import", format: "brep", fileName: `${id}.brep`, data: b64(data), apart: true }) as unknown as Feature;
const oc = getOC() as any;
const write = (shape: any) => text(oc.BRepToolsWrapper.Write(shape.wrapped));

await after([...block("b", 40, 30, 10)], "b");
const solid = bodies().get("b")!;
const brep = write(solid);

// ---------------------------------------------------------------- BRep
for (const [what, data] of [
  ["empty", new Uint8Array(0)],
  ["cut short half way", brep.subarray(0, brep.length >> 1)],
  ["only its first line", brep.subarray(0, brep.indexOf(10) + 1)],
  ["its numbers made nonsense", text(new TextDecoder().decode(brep).replace(/\d+\.\d+/g, "x.y"))],
] as [string, Uint8Array][]) {
  const r = await after([imp("x", data)], "x");
  check(`a BRep file ${what}: refused in words, or a sound body`, (r.errors.length === 1 && words(r.errors[0])) || (!r.errors.length && health(r.body!).healthy), `${r.errors.join("; ")} ${volume(r.body)}`);
}
{
  // Cut short anywhere: the kernel's reader went round for ever on a file cut inside its shapes (the page hung).
  const t0 = performance.now();
  const bad: string[] = [];
  for (let k = 1; k < 20; k++) {
    const r = await after([imp(`cut${k}`, brep.subarray(0, Math.floor((brep.length * k) / 20)))], `cut${k}`);
    if (!(r.errors.length === 1 && words(r.errors[0])) && !(!r.errors.length && health(r.body!).healthy)) bad.push(`${k * 5}%: ${r.errors.join("; ")}`);
  }
  check("a BRep file cut short at every 5% of its length: each refused in words, none hangs", !bad.length && performance.now() - t0 < 60000, `${bad.join(" | ")} ${(performance.now() - t0).toFixed(0)} ms`);
  const { exportSTEP } = await import("replicad");
  const step = new Uint8Array(await (solid as any).blobSTEP().arrayBuffer());
  const t1 = performance.now();
  const sbad: string[] = [];
  for (let k = 1; k < 20; k++) {
    const f = { id: `st${k}`, name: "x.step", type: "import", format: "step", fileName: "x.step", data: b64(step.subarray(0, Math.floor((step.length * k) / 20))), apart: true } as unknown as Feature;
    const r = await after([f], `st${k}`);
    if (!(r.errors.length === 1 && words(r.errors[0])) && !(!r.errors.length && health(r.body!).healthy)) sbad.push(`${k * 5}%: ${r.errors.join("; ")}`);
  }
  void exportSTEP;
  check("a STEP file cut short at every 5% of its length: each refused in words or sound, none hangs", !sbad.length && performance.now() - t1 < 120000, `${sbad.join(" | ")} ${(performance.now() - t1).toFixed(0)} ms`);
}
{
  const edge = write(solid.edges[0]);
  const r = await after([imp("edge", edge)], "edge");
  check("a BRep file of only a line: refused in words (it has no solid), or kept as it is", (r.errors.length === 1 && words(r.errors[0])) || !r.errors.length, `${r.errors.join("; ")} ${r.body ? "body" : "none"}`);
  const face = write(solid.faces[0]);
  const f = await after([imp("face", face)], "face");
  check("a BRep file of only one face (a sheet): refused in words, or kept as it is", (f.errors.length === 1 && words(f.errors[0])) || !f.errors.length, `${f.errors.join("; ")} ${f.body ? "body" : "none"}`);
}
{
  const { makeCompound } = await import("replicad");
  const two = makeCompound([solid.clone(), solid.clone().translate([100, 0, 0])]);
  const r = await after([imp("two", write(two))], "two");
  const got = [...bodies().values()].map((b) => volume(b));
  check("a BRep file of two solids: both come in, a body each of 12000", !r.errors.length && got.length === 2 && got.every((v) => Math.abs(v - 12000) < 1e-6), `${got} ${r.errors.join("; ")}`);
}
{
  const far = solid.clone().translate([9e5, 0, 0]);
  const r = await after([imp("far", write(far))], "far");
  check("a BRep solid 900 m off the origin (the app refuses past 10 km): comes in whole", !r.errors.length && Math.abs(volume(r.body) - 12000) < 1e-3, `${volume(r.body)} ${r.errors.join("; ")}`);
}

// ------------------------------------------------------------- FreeCAD
const doc = (objects: [name: string, type: string, label: string, file: string | null][]) =>
  `<?xml version='1.0' encoding='utf-8'?><Document SchemaVersion="4"><Objects Count="${objects.length}">${objects.map(([n, t]) => `<Object type="${t}" name="${n}"/>`).join("")}</Objects><ObjectData Count="${objects.length}">${objects
    .map(([n, , label, file]) => `<Object name="${n}"><Properties Count="2"><Property name="Label" type="App::PropertyString"><String value="${label}"/></Property>${file ? `<Property name="Shape" type="Part::PropertyPartShape"><Part file="${file}"/></Property>` : ""}</Properties></Object>`)
    .join("")}</ObjectData></Document>`;
const fc = (files: Record<string, Uint8Array>, level: 0 | 6 = 6) => zipSync(files, { level });
for (const [what, bytes] of [
  ["empty", new Uint8Array(0)],
  ["not a zip at all", text("hello, this is not a FreeCAD file")],
  ["cut short half way", (() => { const z = fc({ "Document.xml": text(doc([["Box", "Part::Box", "Box", "Box.brp"]])), "Box.brp": brep }); return z.subarray(0, z.length >> 1); })()],
  ["its end record pointing past the end", (() => { const z = fc({ "Document.xml": text(doc([["Box", "Part::Box", "Box", "Box.brp"]])), "Box.brp": brep }); const c = z.slice(); new DataView(c.buffer).setUint32(c.length - 6, 0x7fffffff, true); return c; })()],
  ["its packed data spoilt", (() => { const z = fc({ "Document.xml": text(doc([["Box", "Part::Box", "Box", "Box.brp"]])), "Box.brp": brep }); const c = z.slice(); for (let i = 60; i < 140; i++) c[i] ^= 0x5a; return c; })()],
  ["a zip without a Document.xml", fc({ "readme.txt": text("hi") })],
  ["a Document.xml that is not XML", fc({ "Document.xml": text("{not xml}") })],
  ["a document naming a shape file that is not in it", fc({ "Document.xml": text(doc([["Box", "Part::Box", "Box", "Missing.brp"]])) })],
  ["a document whose shape file is empty", fc({ "Document.xml": text(doc([["Box", "Part::Box", "Box", "Box.brp"]])), "Box.brp": new Uint8Array(0) })],
] as [string, Uint8Array][]) {
  const m = await said(() => readFcstd(bytes));
  check(`a FreeCAD file ${what}: refused in words`, m !== "" && words(m), m);
}
{
  const shapes = await readFcstd(fc({ "Document.xml": text(doc([["Box", "Part::Box", "Grüße 部品 &lt;1&gt;", "Box.brp"]])), "Box.brp": brep }, 0));
  check("a FreeCAD label in other letters, with &lt; in it: read as written", shapes.length === 1 && shapes[0].name === "Grüße 部品 <1>", shapes.map((s) => s.name));
  const cut = await readFcstd(fc({ "Document.xml": text(doc([["Box", "Part::Box", "Box", "Box.brp"]])), "Box.brp": brep.subarray(0, brep.length >> 1) }));
  const r = await after([{ ...imp("fc", cut[0].brep), fileName: "Box (x.FCStd)" } as Feature], "fc");
  check("a FreeCAD document whose shape is cut short: the body refused in words when built", r.errors.length === 1 && words(r.errors[0]), r.errors.join("; "));
  // 200 objects, each a box: all of them come in, quickly.
  const many: [string, string, string, string][] = [];
  const files: Record<string, Uint8Array> = {};
  for (let i = 0; i < 200; i++) (many.push([`Box${i}`, "Part::Box", `Box ${i}`, `Box${i}.brp`]), (files[`Box${i}.brp`] = brep));
  files["Document.xml"] = text(doc(many));
  const t0 = performance.now();
  const all = await readFcstd(fc(files));
  check("a FreeCAD document of 200 boxes: 200 shapes, read quickly", all.length === 200 && performance.now() - t0 < 5000, `${all.length} in ${(performance.now() - t0).toFixed(0)} ms`);
}
done();
