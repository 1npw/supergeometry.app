// Run: npx tsx tests/pushinout.test.ts - a pocket's floor or a boss's top pushed in and out again and again with
// Offset Face (Add/Cut by the way it goes), past the face it stands on and back: every time exact. Its end as big as
// the shape, its side all one face as long as the outline times the height, the volume the block's and the shape's
// times the height, nothing else. (Moved on its own, a thin ellipse's side came back as a patch close to it, not on
// it: pushed back then, strips of it were left standing, the end grew, and a seam ran round where it was pushed out.)
import type { Feature, SketchEntity } from "../src/doc/types";
import { after, block, check, circle, done, extrude, near, poly, sketch, volume, XY, YZ } from "./kit";
import { shapeValid } from "../src/kernel/engine";

const W = 300;
const H = 100;
const base: Feature[] = block("A", W, W, H);
const turned = (cx: number, cy: number, w: number, h: number, a: number): [number, number][] =>
  [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [cx + x * Math.cos(a) - y * Math.sin(a), cy + x * Math.sin(a) + y * Math.cos(a)]);
const shapes = (cx: number, cy: number): { name: string; e: SketchEntity; sides: number }[] => [
  { name: "thin tilted ellipse", e: { id: "e", kind: "ellipse", center: [cx, cy], rx: 44.721359549995796, ry: 8.944271909999157, rotation: -0.4636476090008061 } as unknown as SketchEntity, sides: 1 },
  { name: "circle", e: circle("c", cx, cy, 20), sides: 1 },
  { name: "turned square", e: poly("q", turned(cx, cy, 40, 25, 0.3)), sides: 4 },
];
// On the block's top, and on its side (the face it stands on upright).
const places = [
  { where: "top", plane: XY(H), at: [150, 150] as [number, number], c: [150, 150, H], ax: 2 },
  { where: "side", plane: YZ(W), at: [150, 50] as [number, number], c: [W, 150, 50], ax: 0 },
];

let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

for (const { where, plane, at, c, ax } of places)
for (const { name: shape, e, sides } of shapes(...at)) {
  const name = `${where}, ${shape}`;
  const sk = sketch("s1", plane, [e]);
  const feats: Feature[] = [...base, sk, extrude("P", sk, -28, "auto", { target: "A", byDirection: true, separate: true })];
  let h = -28;
  const first = await after(feats, "A");
  const others = [0, 1, 2].filter((i) => i !== ax);
  const endOf = (r: any, h: number) => r.bodies[0]?.faces.find((f: any) => f.type === "PLANE" && f.normal[ax] > 0.999 && near(f.center[ax], c[ax] + h, 1e-6) && others.every((i) => near(f.center[i], c[i], 1)));
  let end = endOf(first.r, h);
  const area = end?.area ?? 0;
  const v0 = W * W * H;
  const sideOf = (r: any) => r.bodies[0].faces.filter((f: any) => f.type !== "PLANE" || Math.abs(f.normal[ax]) < 1e-6).filter((f: any) => others.every((i) => near(f.center[i], c[i], 45)));
  const perimeter = sideOf(first.r).reduce((s: number, f: any) => s + f.area, 0) / 28;
  check(`${name}: a pocket 28 deep`, !first.errors.length && !!end && perimeter > 0, first.errors);
  let k = 0;
  for (let i = 0; i < 10; i++) {
    // Somewhere between 90 down and 90 up, never flush with the top (that is the plain block: tested elsewhere).
    let d = 0;
    for (let tries = 0; tries < 50; tries++) {
      d = Math.round(rand() * 160 - 70);
      if (d !== 0 && Math.abs(h + d) >= 3 && Math.abs(h + d) <= 90) break;
    }
    if (!end) break;
    feats.push({ id: `O${++k}`, name: `Offset Face ${k}`, type: "extrude", source: { kind: "face", face: { body: "A", center: end.center, normal: end.normal, area: end.area, step: end.step, curve: end.curve } }, distance: d, mode: "auto", target: "A", byDirection: true, separate: true } as unknown as Feature);
    h += d;
    const got = await after(feats, "A");
    end = endOf(got.r, h);
    const fs = got.r.bodies[0]?.faces ?? [];
    const side = got.body ? sideOf(got.r) : [];
    const sideArea = side.reduce((s: number, f: any) => s + f.area, 0);
    const v = volume(got.body);
    const what = h > 0 ? `a boss ${h} tall` : `a pocket ${-h} deep`;
    check(
      `${name}: pushed ${d > 0 ? "out" : "in"} ${Math.abs(d)} - ${what}, exact`,
      !got.errors.length && !!end && near(end.area, area, area * 1e-6) && fs.length === 6 + sides + 1 && side.length === sides && near(sideArea, perimeter * Math.abs(h), sideArea * 1e-4) && near(v, v0 + area * h, v0 * 1e-7) && fs.every((f: any) => f.area > 1) && shapeValid(got.body!),
      { errors: got.errors, end: end?.area, faces: fs.length, side: [side.length, sideArea, perimeter * Math.abs(h)], v: [v, v0 + area * h] },
    );
  }
}
done();
