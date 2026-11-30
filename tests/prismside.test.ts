// Run: npx tsx tests/prismside.test.ts - Offset Face on the side of an ellipse pulled straight (a boss's, a pocket's, a
// prism's on its own): moved out and in, then again, the side stays one face and the ends are exactly the ellipse
// grown or shrunk by that much (its area plus its outline times the distance plus pi times the distance squared).
// Moved in past where it bends tightest, it is refused in words.
import type { Feature, SketchEntity } from "../src/doc/types";
import { after, block, check, done, extrude, near, sketch, XY } from "./kit";
import { shapeValid } from "../src/kernel/engine";

const RX = 40, RY = 15, T = 30;
const ell = (cx: number, cy: number) => ({ id: "e", kind: "ellipse", center: [cx, cy], rx: RX, ry: RY, rotation: 0.3 }) as unknown as SketchEntity;
const A0 = Math.PI * RX * RY;
const cases: { name: string; feats: Feature[]; body: string; grows: number; end: (f: any) => boolean }[] = [];
{
  const sk = sketch("s1", XY(100), [ell(150, 150)]);
  // (A boss's side pushed out grows the ellipse; a pocket's side pushed out, into the pocket, shrinks it.)
  const top = (f: any) => f.type === "PLANE" && f.normal[2] > 0.99 && near(f.center[2], 130, 1e-6);
  const floor = (f: any) => f.type === "PLANE" && f.normal[2] > 0.99 && near(f.center[2], 70, 1e-6);
  cases.push({ name: "a boss's side", body: "A", grows: 1, end: top, feats: [...block("A", 300, 300, 100), sk, extrude("P", sk, T, "auto", { target: "A", byDirection: true, separate: true })] });
  cases.push({ name: "a pocket's side", body: "A", grows: -1, end: floor, feats: [...block("A", 300, 300, 100), sk, extrude("P", sk, -T, "auto", { target: "A", byDirection: true, separate: true })] });
}
{
  const sk = sketch("s1", XY(0), [ell(0, 0)]);
  cases.push({ name: "an ellipse prism's side", body: "P", grows: 1, end: (f: any) => f.type === "PLANE" && f.normal[2] > 0.99, feats: [sk, extrude("P", sk, T, "new")] });
}
const offset = (id: string, body: string, g: any, d: number): Feature => ({ id, name: id, type: "extrude", source: { kind: "face", face: { body, center: g.center, normal: g.normal, area: g.area, step: g.step, curve: g.curve } }, distance: d, mode: "auto", target: body, byDirection: true, separate: true }) as unknown as Feature;
const faces = (got: any, body: string) => got.r.bodies.find((b: any) => b.id === body)?.faces ?? [];

for (const c of cases) {
  const first = await after(c.feats, c.body);
  const side0 = faces(first, c.body).filter((f: any) => f.type !== "PLANE");
  const P = side0[0]?.area / T;
  check(`${c.name}: made, one curved face`, !first.errors.length && side0.length === 1, first.errors);
  for (const [d1, d2] of [[3, 2], [-3, 2], [8, -2], [-3, -2]]) {
    const grow = (d: number) => c.grows * d;
    const g1 = grow(d1);
    const fs = [...c.feats, offset("O1", c.body, side0[0], d1)];
    const got = await after(fs, c.body);
    // (Shrunk by more than its tightest bend - RY^2 / RX - the side would cross itself.)
    if (-g1 > (RY * RY) / RX) {
      check(`${c.name}: moved ${d1}, past its tightest bend - refused in words`, got.errors.length === 1 && /cross itself/.test(got.errors[0]), got.errors);
      continue;
    }
    const want = (g: number) => A0 + P * g + Math.PI * g * g;
    const sound = (got: any, g: number) => {
      const fa = faces(got, c.body);
      const side = fa.filter((f: any) => f.type !== "PLANE");
      const end = fa.find(c.end);
      return !got.errors.length && side.length === 1 && near(side[0].area, (P + 2 * Math.PI * g) * T, 1e-3) && !!end && near(end.area, want(g), 1e-3) && fa.length === faces(first, c.body).length && shapeValid(got.body!);
    };
    check(`${c.name}: moved ${d1} - the ellipse ${g1 > 0 ? "grown" : "shrunk"} by ${Math.abs(g1)}, exact`, sound(got, g1), { errors: got.errors, faces: faces(got, c.body).map((f: any) => `${f.type} ${f.area.toFixed(2)}`) });
    const moved = faces(got, c.body).find((f: any) => f.type !== "PLANE");
    if (!moved) continue;
    const again = await after([...fs, offset("O2", c.body, moved, d2)], c.body);
    check(`${c.name}: moved ${d1}, then ${d2} more - exact`, sound(again, g1 + grow(d2)), { errors: again.errors, faces: faces(again, c.body).map((f: any) => `${f.type} ${f.area.toFixed(2)}`) });
  }
}
done();
