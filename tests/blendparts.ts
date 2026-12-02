// Parts for the round and bevel tests (blends.test.ts): each a few steps of the kind a printed part is made of -
// a boss on a plate, a pocket and a hole, a bracket, a hollow tray, a shaft with a flat, a slot, ribs... - picked
// for where rounds and bevels used to fail: round faces' seams, inside corners beside outside ones, thin walls.
import type { Feature, SketchEntity } from "../src/doc/types";
import { circle, extrude, poly, profile, rect, sketch, XY, XZ, YZ } from "./kit";
const cut = (id: string, s: Feature, d: number, target = "E") => extrude(id, s, d, "cut", { target });
const join = (id: string, s: Feature, d: number, target = "E") => extrude(id, s, d, "join", { target });
const Z = { origin: [0, 0, 0], dir: [0, 0, 1] };
const rev = (id: string, s: string, es: SketchEntity[], mode = "new", extra = {}) => ({ id, name: id, type: "revolve", source: profile(s, es), axis: Z, angle: 360, mode, ...extra }) as Feature;

export const PARTS: Record<string, () => Feature[]> = {
  boss: () => {
    const s = sketch("s", XY(), [rect("r", 0, 0, 60, 40)]);
    const c = sketch("c", XY(10), [circle("c", 30, 20, 10)]);
    return [s, extrude("E", s, 10), c, join("B", c, 15)];
  },
  bossedge: () => {
    // The boss runs over the plate's side: it crosses the top edge.
    const s = sketch("s", XY(), [rect("r", 0, 0, 60, 40)]);
    const c = sketch("c", XY(), [circle("c", 30, 0, 12)]);
    return [s, extrude("E", s, 10), c, join("B", c, 22)];
  },
  bossedge2: () => {
    const s = sketch("s", XY(), [rect("r", 0, 0, 60, 40)]);
    const c = sketch("c", XY(), [circle("c", 0, 20, 12)]);
    return [s, extrude("E", s, 10), c, join("B", c, 22)];
  },
  // ---- round 2: more states stacked
  slot: () => {
    // A plate with a slot (round ends: lines running smoothly into arcs) and a counterbored hole.
    const s = sketch("s", XY(), [rect("r", 0, 0, 70, 40)]);
    const sl = sketch("sl", XY(10), [poly("l1", [[15, 14], [35, 14]], false), { id: "a1", kind: "arc", a: [35, 14], m: [41, 20], b: [35, 26] }, poly("l2", [[35, 26], [15, 26]], false), { id: "a2", kind: "arc", a: [15, 26], m: [9, 20], b: [15, 14] }] as SketchEntity[]);
    const cb = sketch("cb", XY(10), [circle("cb", 56, 20, 7)]);
    const th = sketch("th", XY(10), [circle("th", 56, 20, 3.5)]);
    return [s, extrude("E", s, 10), sl, cut("S", sl, -6), cb, cut("CB", cb, -4), th, cut("TH", th, -10)];
  },
  ribs: () => {
    // A base with an upright wall and two thin ribs propping it.
    const s = sketch("s", XY(), [rect("r", 0, 0, 60, 40)]);
    const w = sketch("w", XY(6), [rect("w", 0, 0, 60, 5)]);
    const r1 = sketch("r1", YZ(15), [poly("t", [[5, 6], [30, 6], [5, 30]])]);
    const r2 = sketch("r2", YZ(42), [poly("t", [[5, 6], [30, 6], [5, 30]])]);
    return [s, extrude("E", s, 6), w, join("W", w, 30), r1, join("R1", r1, 3), r2, join("R2", r2, 3)];
  },
  roundedbox: () => {
    // A box with its upright corners rounded, hollowed, a hole in a wall and one through a rounded corner's floor.
    const s = sketch("s", XY(), [rect("r", 0, 0, 50, 40)]);
    const ups = [[0, 0], [50, 0], [50, 40], [0, 40]].map(([x, y]) => ({ body: "E", mid: [x, y, 12.5], dir: [0, 0, 1], length: 25 }));
    const h = sketch("h", XZ(), [circle("h", 25, 14, 5)]);
    return [s, extrude("E", s, 25), { id: "F0", name: "F0", type: "fillet", edges: ups, radius: 8 } as Feature, { id: "Sh", name: "Sh", type: "shell", body: "E", faces: [{ body: "E", center: [25, 20, 25], normal: [0, 0, 1], area: 1900 }], thickness: 2.5 } as Feature, h, cut("H", h, -6)];
  },
  xcyl: () => {
    // A bar with a round bar through it at a slant: curved lines where they meet.
    const s = sketch("s", XY(), [rect("r", -25, -10, 25, 10)]);
    const c = sketch("c", { origin: [0, 0, 10], xDir: [1, 0, 0], normal: [0, -0.5, 0.8660254037844386] }, [circle("c", 0, 0, 6)]);
    return [s, extrude("E", s, 20), c, join("C", c, 22, "E"), { id: "C2", name: "C2", type: "extrude", source: profile("c", [circle("c", 0, 0, 6)]), distance: -22, mode: "join", target: "E" } as Feature];
  },
  step: () => {
    // Steps cut into a block, a pocket across two levels, a hole on the step's edge.
    const s = sketch("s", XY(), [rect("r", 0, 0, 60, 40)]);
    const a = sketch("a", XY(24), [rect("a", 20, 0, 60, 40)]);
    const b = sketch("b", XY(16), [rect("b", 40, 0, 60, 40)]);
    const p = sketch("p", XY(24), [rect("p", 8, 12, 30, 28)]);
    const h = sketch("h", XY(24), [circle("h", 40, 20, 4)]);
    return [s, extrude("E", s, 24), a, cut("A", a, -8), b, cut("B", b, -8), p, cut("P", p, -12), h, cut("H", h, -24)];
  },
  ball: () => {
    // A block with a ball-ended groove: a ball cut from its top, and a round bar cut along it.
    const s = sketch("s", XY(), [rect("r", -25, -20, 25, 20)]);
    const es = [{ id: "a", kind: "arc", a: [0, 6], m: [10, 16], b: [0, 26] }, poly("l", [[0, 26], [0, 6]], false)] as SketchEntity[];
    const g = sketch("g", YZ(-25), [circle("g", -8, 20, 5)]);
    return [s, extrude("E", s, 20), sketch("d", XZ(), es), rev("D", "d", es, "cut", { target: "E" }), g, cut("G", g, 50)];
  },
  pocket: () => {
    const s = sketch("s", XY(), [rect("r", 0, 0, 60, 40)]);
    const p = sketch("p", XY(20), [rect("p", 10, 8, 35, 32)]);
    const h = sketch("h", XY(20), [circle("h", 47, 20, 6)]);
    return [s, extrude("E", s, 20), p, cut("P", p, -8), h, cut("H", h, -20)];
  },
  bracket: () => {
    const s = sketch("s", XZ(), [poly("l", [[0, 0], [50, 0], [50, 8], [8, 8], [8, 40], [0, 40]])]);
    const h1 = sketch("h1", XY(8), [circle("a", 32, -15, 5)]);
    const h2 = sketch("h2", YZ(8), [circle("b", -15, 26, 5)]);
    return [s, extrude("E", s, 30), h1, cut("H1", h1, -8), h2, cut("H2", h2, -8)];
  },
  tee: () => {
    const s = sketch("s", XY(), [circle("c", 0, 0, 10)]);
    const t = sketch("t", YZ(0), [circle("d", 0, 20, 7)]);
    return [s, extrude("E", s, 40), t, join("T", t, 25)];
  },
  tray: () => {
    const s = sketch("s", XY(), [rect("r", 0, 0, 50, 40)]);
    return [s, extrude("E", s, 20), { id: "Sh", name: "Sh", type: "shell", body: "E", faces: [{ body: "E", center: [25, 20, 20], normal: [0, 0, 1], area: 2000 }], thickness: 2 } as Feature];
  },
  draft: () => {
    const s = sketch("s", XY(), [rect("r", 0, 0, 40, 30)]);
    const h = sketch("h", XY(20), [circle("h", 20, 15, 7)]);
    return [s, extrude("E", s, 20, "new", { draft: 5 }), h, cut("H", h, -10)];
  },
  wedge: () => {
    const s = sketch("s", XZ(), [poly("w", [[0, 0], [50, 0], [50, 10], [20, 30], [0, 30]])]);
    const c = sketch("c", XY(), [circle("c", 35, -15, 6)]);
    return [s, extrude("E", s, 30), c, join("B", c, 30)];
  },
  shaft: () => {
    const es = [poly("p", [[0, 0], [12, 0], [12, 10], [8, 10], [8, 16], [12, 16], [12, 30], [6, 30], [6, 45], [0, 45]])];
    const f = sketch("f", XY(45), [rect("f", 3, -10, 10, 10)]);
    return [sketch("s", XZ(), es), rev("E", "s", es), f, cut("F", f, -12)];
  },
  prefillet: () => {
    const s = sketch("s", XY(), [rect("r", 0, 0, 40, 30)]);
    const ups = [[0, 0], [40, 0], [40, 30], [0, 30]].map(([x, y]) => ({ body: "E", mid: [x, y, 10], dir: [0, 0, 1], length: 20 }));
    return [s, extrude("E", s, 20), { id: "F0", name: "F0", type: "fillet", edges: ups, radius: 6 } as Feature];
  },
  prechamfer: () => {
    const s = sketch("s", XY(), [rect("r", 0, 0, 40, 30)]);
    const top = [[20, 0, 40], [20, 30, 40], [0, 15, 30], [40, 15, 30]].map(([x, y, l]) => ({ body: "E", mid: [x, y, 20], dir: l === 40 ? [1, 0, 0] : [0, 1, 0], length: l }));
    return [s, extrude("E", s, 20), { id: "C0", name: "C0", type: "chamfer", edges: top, radius: 4 } as Feature];
  },
  dome: () => {
    const s = sketch("s", XY(), [rect("r", -25, -20, 25, 20)]);
    const es = [{ id: "a", kind: "arc", a: [14, 6], m: [14 * Math.SQRT1_2, 6 + 14 * Math.SQRT1_2], b: [0, 20] }, poly("l", [[0, 20], [0, 6], [14, 6]], false)] as SketchEntity[];
    return [s, extrude("E", s, 10), sketch("d", XZ(), es), rev("D", "d", es, "join", { target: "E" })];
  },
  plate: () => {
    const s = sketch("s", XY(), [rect("r", 0, 0, 60, 40)]);
    const h = sketch("h", XY(6), [circle("a", 8, 8, 3), circle("b", 52, 8, 3), circle("c", 52, 32, 3), circle("d", 8, 32, 3), rect("sl", 20, 16, 40, 24)]);
    return [s, extrude("E", s, 6), h, cut("H", h, -6)];
  },
  slopeboss: () => {
    // A cylinder standing through a slanting face: its foot an ellipse.
    const s = sketch("s", XZ(), [poly("w", [[0, 0], [50, 0], [50, 10], [0, 30]])]);
    const c = sketch("c", XY(), [circle("c", 25, -15, 7)]);
    return [s, extrude("E", s, 30), c, join("B", c, 35)];
  },
  loft: () => {
    const a = [rect("r", -15, -15, 15, 15)];
    const b = [circle("c", 0, 0, 10)];
    return [sketch("a", XY(), a), sketch("b", XY(30), b), { id: "E", name: "E", type: "loft", sections: [profile("a", a), profile("b", b)], ruled: false, mode: "new" } as Feature];
  },
  taper: () => {
    const s = sketch("s", XY(), [poly("h", [0, 1, 2, 3, 4, 5].map((k) => [20 * Math.cos((k * Math.PI) / 3), 20 * Math.sin((k * Math.PI) / 3)] as [number, number]))]);
    const h = sketch("h", XY(25), [circle("h", 0, 0, 5)]);
    return [s, extrude("E", s, 25, "new", { taper: 0.6 }), h, cut("H", h, -25)];
  },
  cross: () => {
    // Two bars crossing, joined: inside corners, steps, and a hole through the crossing.
    const s = sketch("s", XY(), [rect("a", -30, -6, 30, 6)]);
    const t = sketch("t", XY(), [rect("b", -6, -25, 6, 25)]);
    const h = sketch("h", XY(16), [circle("h", 0, 0, 3.5)]);
    return [s, extrude("E", s, 10), t, join("T", t, 16), h, cut("H", h, -16)];
  },
};

