// Run: npx tsx tests/offsetupright.test.ts
// Offset Face on a flat face whose neighbours all stand upright on it (a plate's top, with its holes): the face
// pushed out or in as one piece. Carried on neighbour by neighbour it was a cut per hole - the top of an imported
// plate with dozens of holes took a minute to move 1 mm.
import type { Feature } from "../src/doc/types";
import { after, block, check, circle, done, extrude, near, sketch, volume, XY } from "./kit";

const W = 120;
const D = 80;
const H = 10;
const R = 2.5;
const holes: [number, number][] = [];
for (let i = 0; i < 10; i++) for (let j = 0; j < 6; j++) holes.push([10 + i * 11, 12 + j * 11]);
const drill = sketch("hs", XY(H), holes.map(([x, y], k) => circle(`h${k}`, x, y, R)));
const plate = (): Feature[] => [...block("p", W, D, H), drill, extrude("cut", drill, -H, "cut", { target: "p" })];

const base = await after(plate(), "p");
check("a plate with 60 holes builds", !base.errors.length && !!base.body, base.errors);
const v0 = volume(base.body);
const top = W * D - holes.length * Math.PI * R * R;
check("…its volume: the block less the holes", near(v0, top * H, 1e-3 * v0), [v0, top * H]);
const faces0 = base.body!.faces.length;

const push = (d: number): Feature => ({ id: "off", name: "Offset Face 01", type: "extrude", source: { kind: "face", face: { body: "p", center: [W / 2, D / 2, H], normal: [0, 0, 1], area: top } }, distance: d, mode: "auto", target: "p", byDirection: true, separate: true }) as unknown as Feature;

for (const d of [3, -4]) {
  const t0 = Date.now();
  const got = await after([...plate(), push(d)], "p");
  const s = (Date.now() - t0) / 1000;
  const ok = check(`its top moved ${d}: builds`, !got.errors.length && !!got.body, got.errors);
  if (!ok || !got.body) continue;
  check("…the volume changed by the top's area times the distance", near(volume(got.body) - v0, top * d, 1e-6 * v0), [volume(got.body) - v0, top * d]);
  check("…no face more than before: each hole still one round wall", got.body.faces.length === faces0, [got.body.faces.length, faces0]);
  const z = got.body.boundingBox.bounds[1][2];
  check("…the top stands where it was moved to", near(z, H + d, 1e-6), z);
  // (The whole plate and its 60 holes are built in that time too: carried on hole by hole, the move alone was far more.)
  check("…in under 8 s", s < 8, s);
}

// Moved in as deep as the plate is thick: nothing left of it - not this way's to do (the old ways say what they say).
{
  const got = await after([...plate(), push(-H)], "p");
  check("its top moved in the plate's whole thickness: not a plate with a hollow top", !got.body || got.errors.length > 0 || volume(got.body) < v0 * 1e-6 || near(volume(got.body), 0, 1e-6), [got.errors, got.body ? volume(got.body) : null]);
}
done();
