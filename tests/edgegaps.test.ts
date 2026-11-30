// Run: npx tsx tests/edgegaps.test.ts - a closed shape drawn on a face shows how far it is from the face's edges,
// along the sketch's X and Y, to the nearest edge each way (src/sketch/edgeGaps.ts): a shape with a centre (circle,
// rectangle, polygon, ellipse) from its centre, as a hole is; a closed outline from its nearest side. Checked on a
// plain plate, a plate with rounded corners, an L-shaped face whose inner corner sticks out between the shape's
// corners, a face with a hole the shape is drawn round, and shapes that cross an edge (no gaps then). In a sketch with
// no face: the shape of the sketch drawn round it (the smallest, a loop of lines too), and none when there is none.
import type { SketchEntity, Vec2 } from "../src/doc/types";
import { edgeGaps, enclosing, gapThatWay } from "../src/sketch/edgeGaps";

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
// The same rectangle as a closed outline of lines (no centre): measured from its sides.
const box = (cx: number, cy: number, w: number, h: number, rotation = 0): SketchEntity => {
  const [c, s] = [Math.cos(rotation), Math.sin(rotation)];
  const at = (x: number, y: number): Vec2 => [cx + x * c - y * s, cy + x * s + y * c];
  return { id: "o", kind: "polyline", points: [at(-w / 2, -h / 2), at(w / 2, -h / 2), at(w / 2, h / 2), at(-w / 2, h / 2)], closed: true };
};

// A 100 x 60 plate, corner at the origin.
const plate = loop([0, 0], [100, 0], [100, 60], [0, 60]);

// ---- shapes with a centre: from the centre
{
  const g = edgeGaps(rect(20, 15, 10, 6), plate);
  check("rectangle: X from its centre to the left edge", near(g?.[0]?.d, 20) && g?.[0]?.sign === -1 && near(g?.[0]?.from[0], 20) && near(g?.[0]?.to[0], 0), JSON.stringify(g?.[0]));
  check("rectangle: Y from its centre to the bottom edge", near(g?.[1]?.d, 15) && g?.[1]?.sign === -1, JSON.stringify(g?.[1]));
  const r = edgeGaps(rect(85, 50, 10, 6), plate);
  check("rectangle near the far corner: right and top edges", near(r?.[0]?.d, 15) && r?.[0]?.sign === 1 && near(r?.[1]?.d, 10) && r?.[1]?.sign === 1, JSON.stringify(r));
  check("turned rectangle: from its centre all the same", near(edgeGaps(rect(20, 15, 10, 6, Math.PI / 6), plate)?.[0]?.d, 20));
}
{
  const g = edgeGaps(circle(30, 40, 5), plate);
  check("circle: from its centre", near(g?.[0]?.d, 30) && g?.[0]?.sign === -1 && near(g?.[1]?.d, 20) && g?.[1]?.sign === 1, JSON.stringify(g));
}
{
  const g = edgeGaps({ id: "p", kind: "polygon", center: [40, 25], radius: 10, sides: 6, angle: 0 }, plate);
  check("hexagon: from its centre", near(g?.[0]?.d, 40) && near(g?.[1]?.d, 25), JSON.stringify(g));
  const e = edgeGaps({ id: "e", kind: "ellipse", center: [70, 35], rx: 20, ry: 10, rotation: Math.PI / 4 }, plate);
  check("turned ellipse: from its centre", near(e?.[0]?.d, 30) && e?.[0]?.sign === 1 && near(e?.[1]?.d, 25) && e?.[1]?.sign === 1, JSON.stringify(e));
}
{
  // A face with a round hole: a rectangle drawn round the hole is measured to the outer edges; a circle beside it, to
  // the hole where that is nearer.
  const holed = [...plate, { id: "bnd-h", kind: "circle", center: [50, 30], radius: 5 } as SketchEntity];
  const round = edgeGaps(rect(50, 30, 20, 20), holed);
  check("drawn round a hole: to the outer edges", near(round?.[0]?.d, 50) && near(round?.[1]?.d, 30), JSON.stringify(round));
  const beside = edgeGaps(circle(65, 30, 3), holed);
  check("beside a hole: the hole is the nearer edge in X", near(beside?.[0]?.d, 10) && beside?.[0]?.sign === -1 && beside?.[0]?.edge === "bnd-h", JSON.stringify(beside?.[0]));
  check("over a hole's rim: no gaps", edgeGaps(rect(55, 30, 6, 4), holed) === null);
}
{
  check("crossing the edge: no gaps", edgeGaps(rect(2, 30, 10, 6), plate) === null);
  check("outside the face: no gaps", edgeGaps(circle(150, 30, 5), plate) === null);
  check("up against an edge: from its centre, half its width", near(edgeGaps(rect(5, 30, 10, 6), plate)?.[0]?.d, 5));
  check("a line is not a closed shape", edgeGaps({ id: "l", kind: "line", a: [10, 10], b: [20, 20] }, plate) === null);
  check("one gap measured again after a move", near(gapThatWay(rect(30, 15, 10, 6), plate, 0, -1), 30));
}

// ---- a closed outline (no centre): from its nearest side
{
  const g = edgeGaps(box(20, 15, 10, 6), plate);
  check("outline: X gap to the left edge", near(g?.[0]?.d, 15) && g?.[0]?.sign === -1 && near(g?.[0]?.from[0], 15) && near(g?.[0]?.to[0], 0), JSON.stringify(g?.[0]));
  check("outline: Y gap to the bottom edge", near(g?.[1]?.d, 12) && g?.[1]?.sign === -1, JSON.stringify(g?.[1]));
  const t = edgeGaps(box(20, 15, 10, 6, Math.PI / 6), plate);
  check("turned outline: to its corner", near(t?.[0]?.d, 20 - (5 * Math.cos(Math.PI / 6) + 3 * Math.sin(Math.PI / 6))), JSON.stringify(t?.[0]));
}
{
  // Rounded corners (radius 10): a small outline tucked into the corner meets the round, not the straight edge's line.
  const round = [line([10, 0], [90, 0]), arc([90, 10], 10, -Math.PI / 2, 0), line([100, 10], [100, 50]), arc([90, 50], 10, 0, Math.PI / 2), line([90, 60], [10, 60]), arc([10, 50], 10, Math.PI / 2, Math.PI), line([0, 50], [0, 10]), arc([10, 10], 10, Math.PI, 1.5 * Math.PI)];
  const g = edgeGaps(box(5, 3.5, 2, 2), round);
  // Its bottom left corner (4, 2.5): left along y = 2.5 to the round at x = 10 - sqrt(100 - 7.5^2).
  const want = 4 - (10 - Math.sqrt(100 - 7.5 * 7.5));
  check("rounded corner: the X gap is to the round", near(g?.[0]?.d, want, 1e-6), `${g?.[0]?.d} want ${want}`);
  // A circle there, from its centre (5, 5): left along y = 5 to the round at x = 10 - sqrt(100 - 25).
  check("rounded corner: a circle's centre to the round", near(edgeGaps(circle(5, 5, 1), round)?.[0]?.d, 5 - (10 - Math.sqrt(75)), 1e-6));
}
{
  // L-shaped face: the inner corner (40, 30) sticks out between the shape's corners.
  const L = loop([0, 0], [100, 0], [100, 30], [40, 30], [40, 60], [0, 60]);
  const g = edgeGaps(box(70, 15, 50, 10), L);
  // 45..95 x 10..20: up to y = 30 is 10; right edge 5.
  check("L-shaped face: right edge and the step above", near(g?.[0]?.d, 5) && near(g?.[1]?.d, 10), JSON.stringify(g));
  const L2 = loop([0, 0], [100, 0], [100, 50], [60, 50], [60, 20], [50, 20], [50, 50], [0, 50]);
  const r = edgeGaps(box(55, 10, 40, 6), L2);
  // 35..75 x 7..13, a slot from above coming down to y = 20 between its corners: 7 to it.
  check("notch between the corners: the gap is to the notch", near(r?.[1]?.d, 7) && r?.[1]?.sign === 1, JSON.stringify(r?.[1]));
}
{
  const flush = edgeGaps(box(5, 30, 10, 6), plate);
  check("outline up against an edge: a gap of 0, towards that edge", near(flush?.[0]?.d, 0) && flush?.[0]?.sign === -1, JSON.stringify(flush?.[0]));
  check("outline up against an edge: the other way is the far edge", near(gapThatWay(box(5, 30, 10, 6), plate, 0, 1), 90));
}

// ---- a sketch with no face: the shape round it
{
  const big: SketchEntity = { id: "big", kind: "rect", center: [50, 30], w: 100, h: 60, rotation: 0 };
  const small = circle(30, 20, 5);
  const round = enclosing(small, [big, small]);
  check("plain sketch: a circle in a rectangle is measured to the rectangle", round?.length === 1 && round[0].id === "big", JSON.stringify(round?.map((e) => e.id)));
  const g = round && edgeGaps(small, round);
  check("plain sketch: from the circle's centre to the rectangle's sides", near(g?.[0]?.d, 30) && near(g?.[1]?.d, 20) && g?.[0]?.edge === "big", JSON.stringify(g));
  const mid: SketchEntity = { id: "mid", kind: "rect", center: [35, 30], w: 50, h: 40, rotation: 0 };
  check("plain sketch: the smallest shape round it", enclosing(small, [big, mid, small])?.map((e) => e.id).join() === "mid");
  const beside: SketchEntity = { id: "beside", kind: "circle", center: [70, 30], radius: 8 };
  check("plain sketch: a shape beside it is not round it", enclosing(small, [big, beside, small])?.map((e) => e.id).join() === "big");
  check("plain sketch: nothing round it, nothing to measure to", enclosing(circle(150, 20, 5), [big]) === null);
  check("plain sketch: the big one has nothing round it", enclosing(big, [big, small]) === null);
  const lines = loop([0, 0], [80, 0], [80, 40], [0, 40]);
  const inLines = enclosing(small, [...lines, small]);
  check("plain sketch: a loop of lines round it", inLines?.length === 4 && near(edgeGaps(small, inLines!)?.[1]?.d, 20), JSON.stringify(inLines?.map((e) => e.id)));
  check("plain sketch: construction curves are no shape", enclosing(small, [{ ...big, construction: true } as SketchEntity, small]) === null);
}

console.log(failed ? `${failed} FAILED` : "all ok");
process.exit(failed ? 1 : 0);
