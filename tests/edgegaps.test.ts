// Run: npx tsx tests/edgegaps.test.ts - a closed shape drawn on a face shows how far it is from the face's edges,
// along the sketch's X and Y, to the nearest edge each way (src/sketch/edgeGaps.ts). Checked on a plain plate, a
// plate with rounded corners, an L-shaped face whose inner corner sticks out between the shape's corners, a face with
// a hole the shape is drawn round, and shapes that cross an edge (no gaps then).
import type { SketchEntity, Vec2 } from "../src/doc/types";
import { edgeGaps, gapThatWay } from "../src/sketch/edgeGaps";

let failed = 0;
const check = (name: string, ok: boolean, info = "") => {
  if (!ok) failed++;
  console.log(ok ? "ok  " : "FAIL", name, info);
};
const near = (a: number | undefined | null, b: number, tol = 1e-6) => a !== undefined && a !== null && Math.abs(a - b) < tol;

let n = 0;
const line = (a: Vec2, b: Vec2): SketchEntity => ({ id: `bnd-${n++}`, kind: "line", a, b });
const loop = (...pts: Vec2[]) => pts.map((p, i) => line(p, pts[(i + 1) % pts.length]));
const arc = (c: Vec2, r: number, from: number, to: number): SketchEntity => {
  const at = (t: number): Vec2 => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)];
  return { id: `bnd-${n++}`, kind: "arc", a: at(from), m: at((from + to) / 2), b: at(to) };
};
const rect = (cx: number, cy: number, w: number, h: number, rotation = 0): SketchEntity => ({ id: "r", kind: "rect", center: [cx, cy], w, h, rotation });
const circle = (cx: number, cy: number, r: number): SketchEntity => ({ id: "c", kind: "circle", center: [cx, cy], radius: r });

// A 100 x 60 plate, corner at the origin.
const plate = loop([0, 0], [100, 0], [100, 60], [0, 60]);
{
  const g = edgeGaps(rect(20, 15, 10, 6), plate);
  check("rectangle: X gap to the left edge", near(g?.[0]?.d, 15) && g?.[0]?.sign === -1, JSON.stringify(g?.[0]));
  check("rectangle: Y gap to the bottom edge", near(g?.[1]?.d, 12) && g?.[1]?.sign === -1, JSON.stringify(g?.[1]));
  check("rectangle: the X gap ends on the edge", near(g?.[0]?.to[0], 0) && near(g?.[0]?.from[0], 15));
  const r = edgeGaps(rect(85, 50, 10, 6), plate);
  check("rectangle near the far corner: right and top edges", near(r?.[0]?.d, 10) && r?.[0]?.sign === 1 && near(r?.[1]?.d, 7) && r?.[1]?.sign === 1, JSON.stringify(r));
}
{
  const g = edgeGaps(circle(30, 40, 5), plate);
  check("circle: from its side, not its centre", near(g?.[0]?.d, 25) && near(g?.[1]?.d, 15), JSON.stringify(g));
}
{
  const g = edgeGaps({ id: "p", kind: "polygon", center: [50, 30], radius: 10, sides: 6, angle: 0 }, plate);
  check("hexagon in the middle: X to its corner, Y to its flat", near(g?.[0]?.d, 40) && near(g?.[1]?.d, 30 - 10 * Math.sin(Math.PI / 3)), JSON.stringify(g));
}
{
  const g = edgeGaps({ id: "e", kind: "ellipse", center: [50, 30], rx: 20, ry: 10, rotation: Math.PI / 4 }, plate);
  // Turned 45 degrees: as far out each way as sqrt((rx^2 + ry^2) / 2).
  const reach = Math.sqrt((400 + 100) / 2);
  check("turned ellipse: to its furthest point each way", near(g?.[0]?.d, 50 - reach, 1e-6) && near(g?.[1]?.d, 30 - reach, 1e-6), JSON.stringify(g));
}
{
  const g = edgeGaps(rect(20, 15, 10, 6, Math.PI / 6), plate);
  const hw = 5 * Math.cos(Math.PI / 6) + 3 * Math.sin(Math.PI / 6);
  check("turned rectangle: to its corner", near(g?.[0]?.d, 20 - hw), JSON.stringify(g?.[0]));
}
{
  // Rounded corners (radius 10): a circle tucked into the corner meets the round, not the straight edge's line.
  const round = [line([10, 0], [90, 0]), arc([90, 10], 10, -Math.PI / 2, 0), line([100, 10], [100, 50]), arc([90, 50], 10, 0, Math.PI / 2), line([90, 60], [10, 60]), arc([10, 50], 10, Math.PI / 2, Math.PI), line([0, 50], [0, 10]), arc([10, 10], 10, Math.PI, 1.5 * Math.PI)];
  const g = edgeGaps(rect(5, 3.5, 2, 2), round);
  // Its bottom left corner (4, 2.5): left along y = 2.5 to the round at x = 10 - sqrt(100 - 7.5^2).
  const want = 4 - (10 - Math.sqrt(100 - 7.5 * 7.5));
  check("rounded corner: the X gap is to the round", near(g?.[0]?.d, want, 1e-6), `${g?.[0]?.d} want ${want}`);
}
{
  // L-shaped face: the inner corner (40, 30) sticks out between the shape's corners.
  const L = loop([0, 0], [100, 0], [100, 30], [40, 30], [40, 60], [0, 60]);
  const g = edgeGaps(rect(70, 15, 50, 10), L);
  // Rectangle 45..95 x 10..20: up to y = 30 is 10; right edge 5.
  check("L-shaped face: right edge and the step above", near(g?.[0]?.d, 5) && near(g?.[1]?.d, 10), JSON.stringify(g));
  const L2 = loop([0, 0], [100, 0], [100, 50], [60, 50], [60, 20], [50, 20], [50, 50], [0, 50]);
  const r = edgeGaps(rect(55, 10, 40, 6), L2);
  // Rectangle 35..75 x 7..13, a slot from above coming down to y = 20 between its corners: 7 to it.
  check("notch between the corners: the gap is to the notch", near(r?.[1]?.d, 7) && r?.[1]?.sign === 1, JSON.stringify(r?.[1]));
}
{
  // A face with a round hole: a rectangle drawn round the hole is measured to the outer edges; one beside it, to
  // the hole where that is nearer.
  const holed = [...plate, { id: "bnd-h", kind: "circle", center: [50, 30], radius: 5 } as SketchEntity];
  const round = edgeGaps(rect(50, 30, 20, 20), holed);
  check("drawn round a hole: to the outer edges", near(round?.[0]?.d, 40) && near(round?.[1]?.d, 20), JSON.stringify(round));
  const beside = edgeGaps(rect(65, 30, 10, 4), holed);
  check("beside a hole: the hole is the nearer edge in X", near(beside?.[0]?.d, 5) && beside?.[0]?.sign === -1, JSON.stringify(beside?.[0]));
  check("over a hole's rim: no gaps", edgeGaps(rect(55, 30, 6, 4), holed) === null);
}
{
  check("crossing the edge: no gaps", edgeGaps(rect(2, 30, 10, 6), plate) === null);
  check("outside the face: no gaps", edgeGaps(rect(150, 30, 10, 6), plate) === null);
  const flush = edgeGaps(rect(5, 30, 10, 6), plate);
  check("up against an edge: a gap of 0, towards that edge", near(flush?.[0]?.d, 0) && flush?.[0]?.sign === -1, JSON.stringify(flush?.[0]));
  check("up against an edge: the other way is the far edge", near(gapThatWay(rect(5, 30, 10, 6), plate, 0, 1), 90));
  check("a line is not a closed shape", edgeGaps({ id: "l", kind: "line", a: [10, 10], b: [20, 20] }, plate) === null);
}
{
  const g = gapThatWay(rect(30, 15, 10, 6), plate, 0, -1);
  check("one gap measured again after a move", near(g, 25));
}

console.log(failed ? `${failed} FAILED` : "all ok");
process.exit(failed ? 1 : 0);
