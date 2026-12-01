// Run: npx tsx tests/generategeometry.test.ts - Generate Geometry: a 3D Sketch's closed shapes made faces, sewn - a
// solid where they close all round, the rest a surface. On a 40 x 30 x 20 block, the sketch on its top: a tetrahedron's
// six edges from three corners of the top down to the corner under the first (the triangle on the top on the sketch's
// plane, the other three on loop planes) - a solid of 40 x 30 x 20 / 6 = 4000, four faces, sound; its corner moved
// 10 lower, the step follows: 6000. Two of its triangles only: a surface of two faces, no solid. No closed shape: said.
import { after, block, check, done, health } from "./kit";
import { bodies } from "./kit";
import type { Feature, SketchEntity, Vec3 } from "../src/doc/types";

let n = 0;
const straight = (a: Vec3, b: Vec3): SketchEntity => ({ id: `l${n++}`, kind: "spline", points: [[a[0], a[1]], [b[0], b[1]]], z: [a[2] - 20, b[2] - 20], closed: false, mode: "fit", on: "b" }) as SketchEntity;
const sk = (es: SketchEntity[]): Feature => ({ id: "k", name: "Sketch 02", type: "sketch", plane: { origin: [0, 0, 20], xDir: [1, 0, 0], normal: [0, 0, 1] }, entities: es }) as Feature;
const gen = { id: "g", name: "Generate Geometry 01", type: "generate", sketch: "k" } as Feature;
const tetra = (d: Vec3) => {
  const [A, B, C] = [[0, 0, 20], [40, 0, 20], [0, 30, 20]] as Vec3[];
  return [straight(A, B), straight(B, C), straight(C, A), straight(A, d), straight(B, d), straight(C, d)];
};

{
  const { errors } = await after([...block("b", 40, 30, 20), sk(tetra([0, 0, 0])), gen], "b");
  const g = bodies().get("g");
  const h = g && health(g);
  check("a tetrahedron's six edges: one solid of 4000, four faces, sound", !errors.length && !!h && h.healthy && Math.abs(h.volume - 4000) < 1e-3 && g!.faces.length === 4 && !bodies().has("g:1"), { errors, v: h?.volume, faces: g?.faces.length });
  const b = bodies().get("b");
  check("the block itself as it was (24000)", !!b && Math.abs(health(b).volume - 24000) < 1e-3, { v: b && health(b).volume });
}
{
  const { errors } = await after([...block("b", 40, 30, 20), sk(tetra([0, 0, -10])), gen], "b");
  const h = bodies().get("g") && health(bodies().get("g")!);
  check("its corner moved 10 lower: the step follows, 6000", !errors.length && !!h && h.healthy && Math.abs(h.volume - 6000) < 1e-3, { errors, v: h?.volume });
}
{
  // The top triangle and the front one only (A, B, C on the top; A, B, D down the front).
  const [A, B, C, D] = [[0, 0, 20], [40, 0, 20], [0, 30, 20], [0, 0, 0]] as Vec3[];
  const { errors } = await after([...block("b", 40, 30, 20), sk([straight(A, B), straight(B, C), straight(C, A), straight(B, D), straight(D, A)]), gen], "b");
  const g = bodies().get("g");
  check("two triangles meeting at an edge: a surface of two faces, no solid", !errors.length && !!g && g.faces.length === 2 && !g.wrapped.IsNull() && Math.abs(health(g).volume) < 1e-6, { errors, faces: g?.faces.length, v: g && health(g).volume });
}
{
  // A wireframe cube of 10 standing on the top (its floor on the sketch's plane), a diagonal across one side too: a
  // solid of 1000 with six faces (the side the diagonal splits is one face again).
  const c = (x: number, y: number, z: number): Vec3 => [10 + x * 10, 10 + y * 10, 20 + z * 10];
  const sq = (z: number) => [c(0, 0, z), c(1, 0, z), c(1, 1, z), c(0, 1, z)];
  const es = [...[0, 1].flatMap((z) => sq(z).map((p, i, all) => straight(p, all[(i + 1) % 4]))), ...sq(0).map((p, i) => straight(p, sq(1)[i])), straight(c(0, 0, 0), c(1, 0, 1))];
  const { errors } = await after([...block("b", 40, 30, 20), sk(es), gen], "b");
  const g = bodies().get("g");
  const h = g && health(g);
  check("a wireframe cube with a diagonal across a side: a solid of 1000, six faces, sound", !errors.length && !!h && h.healthy && Math.abs(h.volume - 1000) < 1e-3 && g!.faces.length === 6, { errors, v: h?.volume, faces: g?.faces.length });
}
{
  // Between two bodies: a second block 20 off to the right (x 60 to 100); the corners of the facing sides joined -
  // each side's square drawn on its own body, four lines across the gap. A solid of 20 x 30 x 20 = 12000 between them.
  const side = (x: number, on: string) => {
    const q: Vec3[] = [[x, 0, 0], [x, 30, 0], [x, 30, 20], [x, 0, 20]];
    return q.map((p, i) => ({ ...straight(p, q[(i + 1) % 4]), on }) as SketchEntity);
  };
  const across = ([[0, 0], [30, 0], [30, 20], [0, 20]] as const).map(([y, z]) => straight([40, y, z], [60, y, z]));
  const { errors } = await after([...block("b", 40, 30, 20), ...block("c", 40, 30, 20, [60, 0, 0]), sk([...side(40, "b"), ...side(60, "c"), ...across]), gen], "b");
  const g = bodies().get("g");
  const h = g && health(g);
  check("between two blocks: their facing sides' corners joined - a solid of 12000 across the gap, sound", !errors.length && !!h && h.healthy && Math.abs(h.volume - 12000) < 1e-3 && g!.faces.length === 6, { errors, v: h?.volume, faces: g?.faces.length });
}
{
  const { errors } = await after([...block("b", 40, 30, 20), sk([straight([0, 0, 20], [40, 0, 20]), straight([40, 0, 20], [40, 30, 20])]), gen], "b");
  check("lines that close nothing: the step says so", errors.some((e) => /no closed shapes/.test(e)), { errors });
}
done();
