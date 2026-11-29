// Run: npx tsx tests/draggedfillet.test.ts
// Rounds on a solid whose corner was dragged. A side of such a solid is two triangles a few degrees apart; the round
// of an edge beside one of them was kept to under that triangle alone, thinned out towards the corner and left a
// spike of the old corner standing. And what any round must be, whoever made it: one sound solid, smaller than the
// body it was made on.
import type { Feature } from "../src/doc/types";
import { after, block, check, done, volume } from "./kit";

const W = 60;
const D = 40;
const H = 30;
const base = (): Feature[] => [
  ...block("b", W, D, H),
  // The top corner at (W, D, H) pulled down and in: the top and the two sides beside it each become two triangles.
  { id: "drag", name: "Move Vertex 01", type: "moveFace", vertex: { body: "b", at: [W, D, H] }, translate: [-8, -6, -9] } as unknown as Feature,
];

const before = await after(base(), "b");
check("a block with one corner dragged builds", !before.errors.length && !!before.body, before.errors);
const v0 = volume(before.body);

// The top's front edge, y = 0, z = H: it runs from the corner (0, 0, H) to (W, 0, H), beside the dragged corner's triangle.
const edge = { body: "b", mid: [W / 2, 0, H], dir: [1, 0, 0], length: W, steps: ["b"] };
for (const r of [4, 12, 22]) {
  const got = await after([...base(), { id: "f", name: "Fillet 01", type: "fillet", edges: [edge], radius: r } as unknown as Feature], "b");
  const ok = check(`its top front edge rounded ${r}: builds`, !got.errors.length && !!got.body, got.errors);
  if (!ok || !got.body) continue;
  const v1 = volume(got.body);
  // Between flat faces at a right angle: r² (1 - π/4) along the edge, a little less where the round runs out at the ends.
  const want = W * r * r * (1 - Math.PI / 4);
  check(`...takes about what a round of ${r} takes`, v0 - v1 > want * 0.8 && v0 - v1 < want * 1.2, `${(v0 - v1).toFixed(1)} of ${want.toFixed(1)}`);
  check("...one solid", got.body.faces.length > 0 && (got.r.bodies.find((b) => b.id === "b")?.faces.length ?? 0) > 0);
  // No spike: nothing of the old edge is left, neither end of it.
  const pts = got.body.edges.flatMap((e) => [e.startPoint.toTuple(), e.endPoint.toTuple()]);
  const at = (p: number[]) => pts.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-6);
  check("...and no point of the old edge left standing at either end", !at([0, 0, H]) && !at([W, 0, H]), [at([0, 0, H]), at([W, 0, H])]);
}

// An edge with no corner along it (the seam where a round meets the face beside it): said as that.
{
  const fs = [...block("c", 40, 40, 20), { id: "r", name: "Fillet 01", type: "fillet", edges: [{ body: "c", mid: [20, 0, 20], dir: [1, 0, 0], length: 40, steps: ["c"] }], radius: 6 } as unknown as Feature];
  const seam = { body: "c", mid: [20, 6, 20], dir: [1, 0, 0], length: 40, steps: ["c", "r"] };
  const got = await after([...fs, { id: "ch", name: "Chamfer 01", type: "chamfer", edges: [seam], radius: 2 } as unknown as Feature], "c");
  check("a chamfer on the seam of a round: refused as an edge that is smooth already", got.errors.some((e) => /smooth already/.test(e)), got.errors);
}
done();
