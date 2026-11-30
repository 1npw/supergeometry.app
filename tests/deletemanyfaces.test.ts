// Run: npx tsx tests/deletemanyfaces.test.ts - Delete Faces on a body with many faces (a plate with 60 small bosses,
// as a name in text makes): a round on one of its edges taken off, the edge sharp again, and the engine's memory
// grown by little. Each result face was checked against every kept face with a projection the engine never gives
// back: a body of 290 faces took 3.4 GB to delete one fillet face, and broke the engine down (issue #15).
import { check, done } from "./kit";
import { deleteFace } from "../src/kernel/faceEdit";
import { draw, getOC, makeBaseBox, measureVolume, type Shape3D } from "replicad";

const mem = () => {
  const oc = getOC() as unknown as { wasmMemory?: { buffer: ArrayBuffer }; HEAP8?: Int8Array };
  return (oc.wasmMemory?.buffer.byteLength ?? oc.HEAP8?.length ?? 0) / 2 ** 20;
};

let plate: Shape3D = makeBaseBox(120, 70, 5);
// (Each boss a closed spline blob, as a letter's outline is: its side a spline surface - projections onto those are
// what cost, on flat and round faces they are cheap.)
const blob = (x: number, y: number) =>
  draw([x - 2.5, y])
    .smoothSplineTo([x, y + 2.2])
    .smoothSplineTo([x + 2.8, y + 0.3])
    .smoothSplineTo([x + 0.4, y - 2.1])
    .close()
    .sketchOnPlane("XY", 5)
    .extrude(2) as Shape3D;
for (let i = 0; i < 12; i++) for (let j = 0; j < 5; j++) plate = plate.fuse(blob(-50 + i * 9, -24 + j * 12)) as Shape3D;
const sharp = measureVolume(plate);
check("a plate with 60 spline bosses: many faces", plate.faces.length > 120 && plate.faces.some((f) => f.geomType === "EXTRUSION_SURFACE"), [plate.faces.length, [...new Set(plate.faces.map((f) => f.geomType))]]);
// One outer upright edge rounded (the corner at +x, +y).
const rounded = plate.fillet(3, (e) => e.inDirection("Z").containsPoint([60, 35, 2.5])) as Shape3D;
const round = rounded.faces.find((f) => f.geomType === "CYLINDRE" && Math.abs(f.center.x - 60) < 4 && Math.abs(f.center.y - 35) < 4);
check("the round is there", !!round && measureVolume(rounded) < sharp);
const before = mem();
const t0 = Date.now();
const back = deleteFace(rounded, round!);
const grew = mem() - before;
check("the round deleted: the edge sharp again (the volume as before it)", Math.abs(measureVolume(back) - sharp) < sharp * 1e-6, { back: measureVolume(back), sharp });
check("the faces as before the round", back.faces.length === plate.faces.length, [back.faces.length, plate.faces.length]);
// (Before: the engine ran out of memory here and broke down. The joins of its tries to the body grow it a step - a
// few hundred MB on a body this size; the checks of each face, nothing.)
check("the engine's memory grew by little", grew < 600, `${grew.toFixed(0)} MB, ${Date.now() - t0} ms`);
done();
