// Run: npx tsx tests/changeoutline.test.ts - what a step adds or takes away, outlined (tools/changeOutline.ts):
// the lines new with the step and the lines gone with it, green where material was added, red where it was taken
// away - both in one step where it does both (a face tilted about its middle).
import { regenerate } from "../src/kernel/engine";
import type { Feature, FaceRef } from "../src/doc/types";
import type { BodyMesh } from "../src/kernel/protocol";
import { bodyChange, meshVolume } from "../src/tools/changeOutline";
import { block, check, circle, done, extrude, near, sketch, XY } from "./kit";

const mesh = async (fs: Feature[]): Promise<BodyMesh> => ((await regenerate(fs)) as any).bodies[0];
const total = (segs: number[]) => {
  let L = 0;
  for (let k = 0; k + 5 < segs.length; k += 6) L += Math.hypot(segs[k + 3] - segs[k], segs[k + 4] - segs[k + 1], segs[k + 5] - segs[k + 2]);
  return L;
};
const coords = (segs: number[], axis: number) => segs.filter((_, i) => i % 3 === axis);
const zs = (segs: number[]) => [...new Set(coords(segs, 2).map((z) => +z.toFixed(3)))].sort((a, b) => a - b);

const base = block("E", 40, 30, 10);
const b0 = await mesh(base);
check("a block's volume from its triangles", near(meshVolume(b0), 12000, 1e-3), meshVolume(b0));

{
  // Its top pulled up 4 (flush: the result has no line where the block ended).
  const top = sketch("t", XY(10), [{ id: "r", kind: "polyline", points: [[0, 0], [40, 0], [40, 30], [0, 30]], closed: true } as never]);
  const b1 = await mesh([...base, top, extrude("J", top, 4, "join", { target: "E" })]);
  const c = bodyChange(b0, b1);
  // The old rim (140 round) and the new one, and the four corners' new stretch from 10 to 14.
  check("a block made 4 taller: all added - the old rim, the new rim, and the corners between them only", !!c && !c.removed.length && !c.old.removed.length && near(total(c.added), 140 + 16, 1e-3) && near(total(c.old.added), 140, 1e-3) && zs([...c.added, ...c.old.added]).join() === "10,14", c && { added: total(c.added), old: total(c.old.added), removed: total(c.removed) });
  const back = bodyChange(b1, b0);
  check("... and the other way round: all removed, the same lines", !!back && !back.added.length && !back.old.added.length && near(total(back.removed) + total(back.old.removed), 296, 1e-3), back && { added: total(back.added), removed: total(back.removed), old: total(back.old.removed) });
}
{
  // A hole through it: removed - the two rims and the wall's seam, nothing of the block's own outline.
  const h = sketch("h", XY(10), [circle("c", 20, 15, 5)]);
  const b1 = await mesh([...base, h, extrude("H", h, -10, "cut", { target: "E" })]);
  const c = bodyChange(b0, b1);
  const rims = 2 * 2 * Math.PI * 5;
  check("a hole of 5 through it: removed - its two rims (and the wall's seam)", !!c && !c.added.length && total(c.removed) > rims * 0.99 && total(c.removed) < rims + 10.01, c && { added: total(c.added), removed: total(c.removed) });
}
{
  // A plate with a round end, its far flat end pushed far out: the round end is as it was - none of its arcs drawn,
  // though the bigger body may have them in other pieces.
  const s = (len: number) => sketch("p", XY(), [{ id: "l", kind: "polyline", points: [[0, 0], [len, 0], [len, 20], [0, 20]], closed: false } as never, { id: "a", kind: "arc", a: [0, 20], m: [-10, 10], b: [0, 0] } as never]);
  const [a, b] = [await mesh([s(40), extrude("P", s(40), 8)]), await mesh([s(3000), extrude("P", s(3000), 8)])];
  const c = bodyChange(a, b);
  const xs = c ? coords(c.added, 0) : [];
  check("a round-ended plate made longer at its flat end: nothing drawn at the round end", !!c && !c.removed.length && xs.length > 0 && Math.min(...xs) >= 40 - 1e-6, c && { minX: Math.min(...xs) });
}
{
  // The block's top tilted 10 degrees about the line through its middle along y (x = 20): the half at x > 20 goes up
  // (added) or down by the turn's way, the other half the other way - both colours, parted at x = 20.
  const top: FaceRef = { body: "E", center: [20, 15, 10], normal: [0, 0, 1], area: 1200 } as FaceRef;
  const b1 = await mesh([...base, { id: "T", name: "Tilt", type: "moveFace", face: top, translate: [0, 0, 0], rotate: { origin: [20, 15, 10], axis: [0, 1, 0], angle: 10 } } as Feature]);
  const c = bodyChange(b0, b1);
  // (With the body's own lines as they were: those the added half covered, those the other half lost.)
  const [ax, rx] = c ? [coords([...c.added, ...c.old.added], 0), coords([...c.removed, ...c.old.removed], 0)] : [[], []];
  const oneSide = (xs: number[]) => xs.every((x) => x <= 20 + 0.1) || xs.every((x) => x >= 20 - 0.1);
  check("a block's top tilted about its middle: the same volume, and both colours", near(meshVolume(b1), 12000, 1e-2) && !!c && c.added.length > 0 && c.removed.length > 0, c && { added: total(c.added), removed: total(c.removed), v: meshVolume(b1) });
  check("... the added lines all one side of the turn's axis, the removed all the other", ax.length > 0 && rx.length > 0 && oneSide(ax) && oneSide(rx) && Math.sign(ax.reduce((s, x) => s + x - 20, 0)) !== Math.sign(rx.reduce((s, x) => s + x - 20, 0)), { added: [Math.min(...ax), Math.max(...ax)], removed: [Math.min(...rx), Math.max(...rx)] });
  check("... and about as much of each", !!c && Math.abs(total(c.added) + total(c.old.added) - total(c.removed) - total(c.old.removed)) < 0.15 * (total(c.added) + total(c.old.added)), c && { added: total(c.added) + total(c.old.added), removed: total(c.removed) + total(c.old.removed) });
}
{
  // A body the step made: all of it, added. One as it was: nothing. One moved whole: nothing.
  const c = bodyChange(undefined, b0);
  check("a body made by the step: added, every edge of it", !!c && !c.removed.length && near(total(c.added), 4 * (40 + 30 + 10), 1e-3), c && total(c.added));
  check("a body as it was: nothing", bodyChange(b0, b0) === null);
  const moved = await mesh(block("E", 40, 30, 10, [100, 0, 0]));
  check("a body moved whole: nothing", bodyChange(b0, moved) === null);
  // A boss on its top: its foot lies on the block's skin, and is added all the same (the boss's wall is beside it).
  const bs = sketch("bs", XY(10), [circle("c", 20, 15, 6)]);
  const boss = bodyChange(b0, await mesh([...base, bs, extrude("B", bs, 7, "join", { target: "E" })]));
  check("a boss on the block: all added, its foot on the block's top too", !!boss && !boss.removed.length && !boss.old.removed.length && total(boss.added) > 2 * 2 * Math.PI * 6 * 0.99, boss && { added: total(boss.added), removed: total(boss.removed) });
  // Scaled to half about a corner: the shape as it was is all "old"; the new one's lines are inside it - removed.
  const half = bodyChange(b0, await mesh(block("E", 20, 15, 5)));
  check("a block made half the size: its new lines removed, its old ones kept apart", !!half && !half.added.length && total(half.removed) > 0 && total(half.old.removed) + total(half.old.added) > 0, half && { removed: total(half.removed), old: total(half.old.removed) + total(half.old.added) });
}
done();
