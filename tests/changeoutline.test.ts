// Run: npx tsx tests/changeoutline.test.ts - what a step adds or takes away, outlined (tools/changeOutline.ts):
// the lines new with the step and the lines gone with it, green where the body gained material, red where it lost.
import { regenerate } from "../src/kernel/engine";
import type { Feature } from "../src/doc/types";
import type { BodyMesh } from "../src/kernel/protocol";
import { bodyChange, meshVolume } from "../src/tools/changeOutline";
import { block, check, circle, done, extrude, near, sketch, XY } from "./kit";

const mesh = async (fs: Feature[]): Promise<BodyMesh> => ((await regenerate(fs)) as any).bodies[0];
const total = (segs: number[]) => {
  let L = 0;
  for (let k = 0; k + 5 < segs.length; k += 6) L += Math.hypot(segs[k + 3] - segs[k], segs[k + 4] - segs[k + 1], segs[k + 5] - segs[k + 2]);
  return L;
};
const zs = (segs: number[]) => [...new Set(segs.filter((_, i) => i % 3 === 2).map((z) => +z.toFixed(3)))].sort((a, b) => a - b);

const base = block("E", 40, 30, 10);
const b0 = await mesh(base);
check("a block's volume from its triangles", near(meshVolume(b0), 12000, 1e-3), meshVolume(b0));

{
  // Its top pulled up 4 (flush: the result has no line where the block ended).
  const top = sketch("t", XY(10), [{ id: "r", kind: "polyline", points: [[0, 0], [40, 0], [40, 30], [0, 30]], closed: true } as never]);
  const b1 = await mesh([...base, top, extrude("J", top, 4, "join", { target: "E" })]);
  const c = bodyChange(b0, b1);
  // The old rim (140 round) and the new one, and the four corners' new stretch from 10 to 14.
  check("a block made 4 taller: added - the old rim, the new rim, and the corners between them only", !!c && c.added && near(total(c.segs), 140 + 140 + 16, 1e-3) && zs(c.segs).join() === "10,14", c && { added: c.added, len: total(c.segs), zs: zs(c.segs) });
  const back = bodyChange(b1, b0);
  check("... and the other way round: removed, the same lines", !!back && !back.added && near(total(back.segs), 296, 1e-3), back && { added: back.added, len: total(back.segs) });
}
{
  // A hole through it: removed - the two rims and the wall's seam, nothing of the block's own outline.
  const h = sketch("h", XY(10), [circle("c", 20, 15, 5)]);
  const b1 = await mesh([...base, h, extrude("H", h, -10, "cut", { target: "E" })]);
  const c = bodyChange(b0, b1);
  const rims = 2 * 2 * Math.PI * 5;
  check("a hole of 5 through it: removed - its two rims (and the wall's seam)", !!c && !c.added && total(c.segs) > rims * 0.99 && total(c.segs) < rims + 10.01, c && { added: c.added, len: total(c.segs) });
}
{
  // A plate with a round end, its far flat end pushed far out: the round end is as it was - none of its arcs drawn,
  // though the bigger body has them in other pieces.
  const pts = [[0, 0], [40, 0], [40, 20], [0, 20]];
  const s = (len: number) => sketch("p", XY(), [{ id: "l", kind: "polyline", points: [[0, 0], [len, 0], [len, 20], [0, 20]], closed: false } as never, { id: "a", kind: "arc", a: [0, 20], m: [-10, 10], b: [0, 0] } as never]);
  const [a, b] = [await mesh([s(40), extrude("P", s(40), 8)]), await mesh([s(3000), extrude("P", s(3000), 8)])];
  const c = bodyChange(a, b);
  const xs = c ? c.segs.filter((_, i) => i % 3 === 0) : [];
  check("a round-ended plate made longer at its flat end: nothing drawn at the round end", !!c && c.added && xs.length > 0 && Math.min(...xs) >= 40 - 1e-6, c && { added: c.added, minX: Math.min(...xs), pieces: [a.edgePositions.length / 6, b.edgePositions.length / 6] });
  void pts;
}
{
  // A body the step made: all of it, added.
  const c = bodyChange(undefined, b0);
  check("a body made by the step: added, every edge of it", !!c && c.added && near(total(c.segs), 4 * (40 + 30 + 10), 1e-3), c && total(c.segs));
  check("a body as it was: nothing", bodyChange(b0, b0) === null);
}
done();
