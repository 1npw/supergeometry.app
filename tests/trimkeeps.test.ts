// Run: npx tsx tests/trimkeeps.test.ts
// Trimmed, a spline or an ellipse keeps its shape: what is left was a fit spline through 13 points of it - a wavy
// spline's long piece strayed 1.6 from where it was, an ellipse's 0.1.
import type { SketchEntity, Vec2 } from "../src/doc/types";
import { trim } from "../src/sketch/edit";
import { closestOnPrim, entityPrims, evalPrim } from "../src/sketch/curves";

let failed = 0;
const check = (name: string, ok: boolean, info = "") => {
  if (!ok) failed++;
  console.log(ok ? "ok  " : "FAIL", name, ok ? "" : info);
};
/** How far what is left strays from the curve it was cut from. */
const strays = (from: SketchEntity, kept: SketchEntity[]) => {
  let worst = 0;
  for (const e of kept) for (let k = 0; k <= 400; k++) worst = Math.max(worst, closestOnPrim(entityPrims(from)[0], evalPrim(entityPrims(e)[0], k / 400)).d);
  return worst;
};

{
  const pts: Vec2[] = Array.from({ length: 21 }, (_, i) => [i * 2, i % 2 ? 3 : -3]);
  const sp: SketchEntity = { id: "s", kind: "spline", points: pts, closed: false, mode: "fit" };
  const out = trim([sp, { id: "l", kind: "line", a: [38, -10], b: [38, 10] }], "s", [39.5, 0]);
  const kept = out.filter((e) => e.kind === "spline");
  const d = strays(sp, kept);
  check("a wavy spline with its end trimmed: what is left follows it (to 0.1)", kept.length === 1 && d < 0.1, `strays ${d}`);
}
{
  const el: SketchEntity = { id: "e", kind: "ellipse", center: [0, 0], rx: 20, ry: 4, rotation: 0.4 };
  const cut = (x: number): SketchEntity => ({ id: "m", kind: "line", a: [x * Math.cos(0.4) - 10 * -Math.sin(0.4), x * Math.sin(0.4) - 10 * Math.cos(0.4)], b: [x * Math.cos(0.4) + 10 * -Math.sin(0.4), x * Math.sin(0.4) + 10 * Math.cos(0.4)] });
  const out = trim([el, cut(18)], "e", [20 * Math.cos(0.4), 20 * Math.sin(0.4)]);
  const kept = out.filter((e) => e.id !== "m");
  const d = strays(el, kept);
  check("an ellipse with its tip trimmed: a part of the same ellipse", kept.length === 1 && kept[0].kind === "ellipse" && d < 1e-9, `${kept.map((e) => e.kind)} strays ${d}`);
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
