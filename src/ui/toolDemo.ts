// What a tool does, shown: the pointer resting on a tool - on the line at the bottom, in its lists, on the round
// buttons beside a pick - brings up a small window with a few seconds of animation, a tiny part being worked on by
// that tool. Not the model, and nothing the geometry engine makes: a toy scene of a few flat-shaded faces drawn on a
// canvas, so it costs nothing and comes up at once. One scene a tool (`DEMOS`, by the tool's id), each a function of
// time from 0 to 1; a tool with none shows no window.
//
// Green is what the tool adds, red what it takes away, yellow what is picked - as on the model.

import { settings } from "../settings";

type V = [number, number, number];
type V2 = [number, number];

const GREY = "#aeb4be";
const ADD = "#4ade80";
const CUT = "#ff5a5a";
const PICK = "#f2cc5c";
const BLUE = "#7fb2ff";
const DARK = "#2b2e35";
const LINE = "#16181c";

// ------------------------------------------------------------------ the little scene

interface Face {
  pts: V[];
  color: string;
  alpha: number;
  /** Its outline drawn (not the strips of a round side). */
  edge: boolean;
  /** Drawn whichever way it faces (a sheet, a disc lying on a face). */
  flat: boolean;
  layer: number;
}
interface Seg {
  a: V;
  b: V;
  color: string;
  dash: boolean;
  w: number;
  layer: number;
}
interface Label {
  at: V;
  text: string;
  color: string;
}

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V): V => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mid = (pts: V[]): V => mul(pts.reduce((s, p) => add(s, p), [0, 0, 0] as V), 1 / pts.length);
const normalOf = (pts: V[]): V => {
  let n: V = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) n = add(n, cross(pts[i], pts[(i + 1) % pts.length]));
  return unit(n);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
/** 0 to 1 over the part of the time from `a` to `b`, eased. */
const span = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)));
const circle = (c: V2, r: number, z: number, n = 28): V[] => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((i / n) * 2 * Math.PI), c[1] + r * Math.sin((i / n) * 2 * Math.PI), z] as V);
const turn = (p: V, deg: number, c: V2 = [0, 0]): V => {
  const a = (deg * Math.PI) / 180;
  const [x, y] = [p[0] - c[0], p[1] - c[1]];
  return [c[0] + x * Math.cos(a) - y * Math.sin(a), c[1] + x * Math.sin(a) + y * Math.cos(a), p[2]];
};

interface Look {
  alpha?: number;
  layer?: number;
  edge?: boolean;
  flat?: boolean;
}

class Scene {
  faces: Face[] = [];
  segs: Seg[] = [];
  labels: Label[] = [];
  /** Everything put in while `fn` runs, changed point by point (moved, turned). */
  private map: ((p: V) => V) | null = null;
  moved(fn: (p: V) => V, build: () => void): void {
    const was = this.map;
    this.map = was ? (p) => was(fn(p)) : fn;
    build();
    this.map = was;
  }
  private at = (p: V): V => (this.map ? this.map(p) : p);

  face(pts: V[], color: string, look: Look = {}): void {
    this.faces.push({ pts: pts.map(this.at), color, alpha: look.alpha ?? 1, edge: look.edge ?? true, flat: look.flat ?? false, layer: look.layer ?? 0 });
  }
  line(a: V, b: V, color = LINE, dash = false, w = 1.6, layer = 5): void {
    this.segs.push({ a: this.at(a), b: this.at(b), color, dash, w, layer });
  }
  path(pts: V[], color = LINE, dash = false, closed = false, w = 1.6, layer = 5): void {
    for (let i = 0; i + 1 < pts.length; i++) this.line(pts[i], pts[i + 1], color, dash, w, layer);
    if (closed && pts.length > 2) this.line(pts[pts.length - 1], pts[0], color, dash, w, layer);
  }
  arrow(a: V, b: V, color = PICK): void {
    this.line(a, b, color, false, 2.2, 6);
    const d = unit(sub(b, a));
    const side = unit(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]));
    const h = 3.2;
    for (const s of [1, -1]) this.line(b, add(sub(b, mul(d, h)), mul(side, s * h * 0.6)), color, false, 2.2, 6);
  }
  text(at: V, text: string, color = "#fff"): void {
    this.labels.push({ at: this.at(at), text, color });
  }

  /** A flat outline pulled along `dir`: its two ends and its sides, each facing out. `round`: the sides are strips of one round face. */
  prism(poly: V[], dir: V, color: string, look: Look & { round?: boolean | ((i: number) => boolean) } = {}): void {
    const far = poly.map((p) => add(p, dir));
    const centre = mid([...poly, ...far]);
    const out = (pts: V[]) => (dot(normalOf(pts), sub(mid(pts), centre)) < 0 ? [...pts].reverse() : pts);
    this.face(out(poly), color, look);
    this.face(out(far), color, look);
    for (let i = 0; i < poly.length; i++) {
      const j = (i + 1) % poly.length;
      const round = typeof look.round === "function" ? look.round(i) : !!look.round;
      this.face(out([poly[i], poly[j], far[j], far[i]]), color, { ...look, edge: look.edge !== false && !round });
    }
  }
  box(a: V, b: V, color = GREY, look: Look = {}): void {
    this.prism([[a[0], a[1], a[2]], [b[0], a[1], a[2]], [b[0], b[1], a[2]], [a[0], b[1], a[2]]], [0, 0, b[2] - a[2]], color, look);
  }
  cyl(c: V2, r: number, z0: number, z1: number, color = GREY, look: Look = {}): void {
    this.prism(circle(c, r, z0), [0, 0, z1 - z0], color, { ...look, round: true });
  }
  /** A flat round patch lying at height z (a hole's mouth, a boss's foot). */
  disc(c: V2, r: number, z: number, color: string, look: Look = {}): void {
    this.face(circle(c, r, z), color, { flat: true, layer: 1, ...look });
  }
  /** A side view turned round the upright axis from a0 to a1 degrees: [how far out, how high] along it. */
  lathe(prof: V2[], a0: number, a1: number, color = GREY, n = 26, look: Look = {}): void {
    const steps = Math.max(1, Math.round((n * Math.abs(a1 - a0)) / 360));
    const at = (k: number, i: number): V => turn([prof[i][0], 0, prof[i][1]], lerp(a0, a1, k / steps));
    const zMid = prof.reduce((s, p) => s + p[1], 0) / prof.length;
    for (let k = 0; k < steps; k++)
      for (let i = 0; i + 1 < prof.length; i++) {
        let pts = [at(k, i), at(k + 1, i), at(k + 1, i + 1), at(k, i + 1)];
        const [n3, c] = [normalOf(pts), mid(pts)];
        const outward = Math.abs(n3[2]) > 0.95 ? n3[2] * (c[2] - zMid) : n3[0] * c[0] + n3[1] * c[1];
        if (outward < 0) pts = pts.reverse();
        this.face(pts, color, { ...look, edge: false });
      }
  }
}

// ------------------------------------------------------------------ drawing it

const EYE = unit([0.74, -0.62, 0.52]);
const RIGHT = unit(cross([0, 0, 1], EYE));
const UP = cross(EYE, RIGHT);
const LIGHT = unit([0.25, -0.45, 0.86]);

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}

function draw(g: CanvasRenderingContext2D, s: Scene, w: number, h: number, zoom: number): void {
  g.clearRect(0, 0, w, h);
  const P = (p: V): V2 => [w / 2 + dot(p, RIGHT) * zoom, h * 0.56 - dot(p, UP) * zoom];
  type Item = { depth: number; layer: number; run: () => void };
  const items: Item[] = [];
  for (const f of s.faces) {
    const n = normalOf(f.pts);
    const facing = dot(n, EYE);
    if (!f.flat && facing <= 0.001) continue;
    items.push({
      depth: dot(mid(f.pts), EYE),
      layer: f.layer,
      run: () => {
        g.beginPath();
        f.pts.forEach((p, i) => (i ? g.lineTo(...P(p)) : g.moveTo(...P(p))));
        g.closePath();
        g.globalAlpha = f.alpha;
        g.fillStyle = shade(f.color, 0.62 + 0.38 * Math.max(0, dot(facing < 0 ? mul(n, -1) : n, LIGHT)));
        g.fill();
        if (f.edge) {
          g.strokeStyle = LINE;
          g.lineWidth = 1.3;
          g.lineJoin = "round";
          g.stroke();
        } else {
          // (A round side's strips: closed up, so no hair of the ground shows between them.)
          g.strokeStyle = g.fillStyle;
          g.lineWidth = 0.8;
          g.stroke();
        }
        g.globalAlpha = 1;
      },
    });
  }
  for (const l of s.segs)
    items.push({
      depth: dot(mid([l.a, l.b]), EYE) + 0.05,
      layer: l.layer,
      run: () => {
        g.beginPath();
        g.moveTo(...P(l.a));
        g.lineTo(...P(l.b));
        g.setLineDash(l.dash ? [4, 3] : []);
        g.strokeStyle = l.color;
        g.lineWidth = l.w;
        g.lineCap = "round";
        g.stroke();
        g.setLineDash([]);
      },
    });
  items.sort((a, b) => a.layer - b.layer || a.depth - b.depth);
  for (const it of items) it.run();
  g.font = "600 11px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const t of s.labels) {
    const [x, y] = P(t.at);
    g.fillStyle = "rgba(20,22,26,0.85)";
    const wd = g.measureText(t.text).width + 8;
    g.beginPath();
    g.roundRect(x - wd / 2, y - 8, wd, 16, 5);
    g.fill();
    g.fillStyle = t.color;
    g.fillText(t.text, x, y + 0.5);
  }
}

// ------------------------------------------------------------------ the scenes, a tool each

type Demo = (t: number, s: Scene) => void;

/** The floor's square, so a part stands on something. */
const ground = (s: Scene, r = 26) => s.face([[-r, -r, 0], [r, -r, 0], [r, r, 0], [-r, r, 0]], "#3a3e47", { flat: true, layer: -5, edge: false, alpha: 0.55 });
const rect = (x0: number, y0: number, x1: number, y1: number, z: number): V[] => [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]];
/** A block's side view with one top corner rounded or cut by r: x from 0 to w, z from 0 to h. */
const corner = (w: number, h: number, r: number, round: boolean): V2[] => {
  const out: V2[] = [[0, 0], [w, 0]];
  if (r < 0.05) out.push([w, h]);
  else if (round) for (let i = 0; i <= 8; i++) out.push([w - r + r * Math.cos((i / 8) * (Math.PI / 2)), h - r + r * Math.sin((i / 8) * (Math.PI / 2))]);
  else out.push([w, h - r], [w - r, h]);
  out.push([0, h]);
  return out;
};
const blend = (round: boolean): Demo => (t, s) => {
  ground(s);
  const r = 9 * span(t, 0.1, 0.75);
  const prof = corner(30, 16, r, round);
  s.prism(prof.map(([x, z]) => [x - 15, -14, z] as V), [0, 28, 0], GREY, { round: (i) => round && r > 0.05 && i >= 1 && i <= 8 });
  if (r < 8.9) s.line([15, -14, 16], [15, 14, 16], PICK, false, 2.6);
};
const copies = (ring: boolean): Demo => (t, s) => {
  ground(s);
  const n = 4;
  for (let k = 0; k < n; k++) {
    const on = k === 0 ? 1 : span(t, 0.08 + (k - 1) * 0.2, 0.3 + (k - 1) * 0.2);
    if (on <= 0) continue;
    const place = (p: V): V => (ring ? turn(add(p, [15, 0, 0]), k * 90) : add(p, [-21 + k * 14, 0, 0]));
    s.moved(place, () => s.box([-4.5, -4.5, 0], [4.5, 4.5, 9 * on], k ? ADD : GREY));
  }
  if (ring) s.line([0, 0, 0], [0, 0, 20], BLUE, true);
  else s.arrow([-21, -9, 0], [22, -9, 0]);
};
const combine = (kind: "union" | "subtract" | "intersect"): Demo => (t, s) => {
  ground(s);
  const p = span(t, 0.25, 0.8);
  if (kind === "union") {
    s.box([-16, -9, 0], [4, 9, 14], GREY);
    s.cyl([8, 0], 9, 0, 14, p > 0.5 ? GREY : ADD);
    if (p > 0.5) s.text([0, 0, 22], "one body");
  } else if (kind === "subtract") {
    s.box([-16, -10, 0], [14, 10, 12], GREY);
    if (p < 1) s.cyl([4, 0], 6.5, lerp(0, 13, p), 20, CUT, { alpha: 1 - p * 0.9 });
    if (p > 0.05) s.disc([4, 0], 6.5, 12.02, DARK);
  } else {
    if (p < 1) {
      s.box([-16, -9, 0], [4, 9, 14], GREY, { alpha: 1 - p });
      s.cyl([6, 0], 10, 0, 14, GREY, { alpha: 1 - p });
    }
    // What both hold: the part of the round one inside the block's end.
    const lens = circle([6, 0], 10, 0, 36).filter((q) => q[0] <= 4.001);
    s.prism([[4, -9.8, 0], ...lens.filter((q) => Math.abs(q[1]) < 9.8), [4, 9.8, 0]], [0, 0, 14], p > 0.3 ? ADD : PICK, { round: true });
  }
};
const feature = (kind: "boss" | "rib" | "lip" | "snap" | "hole"): Demo => (t, s) => {
  ground(s);
  const p = span(t, 0.12, 0.72);
  if (kind === "rib") {
    s.box([-16, -12, 0], [16, 12, 4], GREY);
    s.box([-16, 8, 4], [16, 12, 20], GREY);
    if (p > 0.02) s.prism([[-1.5, 8, 4], [-1.5, 8 - 14 * p, 4], [-1.5, 8, 4 + 14 * p]], [3, 0, 0], ADD);
    return;
  }
  if (kind === "lip") {
    s.box([-15, -11, 0], [15, 11, 10], GREY);
    s.face(rect(-12.5, -8.5, 12.5, 8.5, 10.02), DARK, { flat: true, layer: 1 });
    if (p > 0.02) for (const [a, b] of [[[-15, -11], [15, -9.5]], [[-15, 9.5], [15, 11]], [[-15, -9.5], [-13.5, 9.5]], [[13.5, -9.5], [15, 9.5]]] as V2[][]) s.box([a[0], a[1], 10], [b[0], b[1], 10 + 3.5 * p], ADD);
    return;
  }
  s.box([-16, -12, 0], [16, 12, 6], GREY);
  if (kind === "hole") {
    if (p < 1) s.cyl([0, 0], 5, lerp(22, 7, p), lerp(34, 19, p), CUT, { alpha: 0.9 - p * 0.6 });
    if (p > 0.45) s.disc([0, 0], 5, 6.02, DARK);
    if (p > 0.45) s.disc([0, 0], 7.5, 6.01, "#8a909b", { layer: 0.5 });
  } else if (kind === "boss") {
    if (p > 0.02) s.cyl([0, 0], 6, 6, 6 + 12 * p, ADD);
    if (p > 0.02) s.disc([0, 0], 2.6, 6.03 + 12 * p, DARK, { layer: 2 });
  } else {
    // A snap hook: a springy arm with a barb at its top.
    if (p > 0.02) s.box([-2, -4, 6], [2, 4, 6 + 13 * p], ADD);
    if (p > 0.7) s.prism([[2, -4, 15], [2 + 3.5 * span(t, 0.6, 0.8), -4, 15], [2, -4, 19]], [0, 8, 0], ADD);
  }
};

export const DEMOS: Record<string, Demo> = {
  sketch: (t, s) => {
    ground(s);
    s.face(rect(-18, -14, 18, 14, 0.2), "#4d6ea8", { flat: true, alpha: 0.35, layer: -1 });
    const pts = rect(-12, -8, 6, 8, 0.4);
    const n = span(t, 0.05, 0.6) * 4;
    for (let i = 0; i < 4; i++) {
      const k = clamp(n - i);
      if (k > 0) s.line(pts[i], add(pts[i], mul(sub(pts[(i + 1) % 4], pts[i]), k)), "#fff", false, 2);
    }
    const c = span(t, 0.55, 0.85);
    if (c > 0) s.path(circle([10, 0], 5, 0.4, 24).slice(0, Math.max(2, Math.round(24 * c) + 1)), "#fff", false, c >= 1, 2);
  },
  extrude: (t, s) => {
    ground(s);
    const h = 18 * span(t, 0.15, 0.75);
    s.face(rect(-11, -8, 11, 8, 0.2), "#4d8dff", { flat: true, alpha: 0.75, layer: -1 });
    if (h > 0.3) s.box([-11, -8, 0], [11, 8, h], ADD);
    s.arrow([0, 0, h + 1], [0, 0, h + 9]);
  },
  revolve: (t, s) => {
    ground(s);
    const a = 360 * span(t, 0.12, 0.8);
    const prof: V2[] = [[0, 0], [11, 0], [11, 5], [5, 9], [5, 20], [0, 20]];
    s.line([0, 0, -3], [0, 0, 27], BLUE, true);
    if (a > 4) s.lathe(prof, 0, a, ADD);
    s.path(prof.map(([r, z]) => [r, 0, z] as V), "#fff", false, true, 2, 6);
  },
  sweep: (t, s) => {
    ground(s);
    // A round bar carried along a bend: up, round the corner, and along.
    const path: V[] = [];
    for (let i = 0; i <= 6; i++) path.push([-14, 0, i * 2]);
    for (let i = 1; i <= 8; i++) path.push([-14 + 9 * (1 - Math.cos((i / 8) * (Math.PI / 2))), 0, 12 + 9 * Math.sin((i / 8) * (Math.PI / 2))]);
    for (let i = 1; i <= 7; i++) path.push([-5 + i * 3, 0, 21]);
    s.path(path, BLUE, true);
    const upTo = Math.max(1, Math.round((path.length - 1) * span(t, 0.1, 0.8)));
    const ring = (k: number): V[] => {
      const d = unit(sub(path[Math.min(k + 1, path.length - 1)], path[Math.max(k - 1, 0)]));
      const side: V = [0, 1, 0];
      const up = cross(d, side);
      return Array.from({ length: 14 }, (_, i) => add(path[k], add(mul(side, 3.6 * Math.cos((i / 14) * 2 * Math.PI)), mul(up, 3.6 * Math.sin((i / 14) * 2 * Math.PI)))));
    };
    for (let k = 0; k < upTo; k++) {
      const [a, b] = [ring(k), ring(k + 1)];
      for (let i = 0; i < 14; i++) {
        const j = (i + 1) % 14;
        const pts = [a[i], a[j], b[j], b[i]];
        s.face(dot(normalOf(pts), sub(mid(pts), path[k])) < 0 ? pts.reverse() : pts, ADD, { edge: false });
      }
    }
    s.face(ring(upTo).reverse(), ADD);
    s.path(ring(0), "#fff", false, true, 2, 6);
  },
  loft: (t, s) => {
    ground(s);
    const n = 24;
    const square = (i: number): V2 => {
      const a = ((i + 0.5) / n) * 2 * Math.PI;
      const k = 11 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      return [k * Math.cos(a), k * Math.sin(a)];
    };
    const round = (i: number): V2 => [6 * Math.cos(((i + 0.5) / n) * 2 * Math.PI), 6 * Math.sin(((i + 0.5) / n) * 2 * Math.PI)];
    const ring = (k: number): V[] => Array.from({ length: n }, (_, i) => [lerp(square(i)[0], round(i)[0], ease(k)), lerp(square(i)[1], round(i)[1], ease(k)), 22 * k] as V);
    const top = span(t, 0.12, 0.78);
    const steps = 10;
    for (let k = 0; k < steps && (k + 1) / steps <= top + 1e-6; k++) {
      const [a, b] = [ring(k / steps), ring((k + 1) / steps)];
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        s.face([a[i], a[j], b[j], b[i]], ADD, { edge: false });
      }
    }
    s.path(ring(0), "#fff", false, true, 2, 6);
    s.path(ring(1), "#fff", false, true, 2, 6);
    if (top > 0.05) s.face(ring(Math.floor(top * steps) / steps), ADD, { flat: true });
  },
  hole: feature("hole"),
  boss: feature("boss"),
  rib: feature("rib"),
  lip: feature("lip"),
  snap: feature("snap"),
  fillet: blend(true),
  chamfer: blend(false),
  shell: (t, s) => {
    ground(s);
    const d = 11 * span(t, 0.15, 0.75);
    s.box([-14, -11, 0], [14, 11, 14], GREY);
    if (d > 0.2) {
      // The hollow: its floor and the two inner walls that show, sinking.
      s.face(rect(-11.5, -8.5, 11.5, 8.5, 14 - d), "#7d838e", { flat: true, layer: 1 });
      s.face([[-11.5, 8.5, 14], [11.5, 8.5, 14], [11.5, 8.5, 14 - d], [-11.5, 8.5, 14 - d]], "#8f95a0", { flat: true, layer: 1 });
      s.face([[-11.5, -8.5, 14], [-11.5, 8.5, 14], [-11.5, 8.5, 14 - d], [-11.5, -8.5, 14 - d]], "#6f7580", { flat: true, layer: 1 });
    } else s.face(rect(-14, -11, 14, 11, 14.02), PICK, { flat: true, alpha: 0.6, layer: 1 });
  },
  offsetFace: (t, s) => {
    ground(s);
    const d = 9 * span(t, 0.15, 0.75);
    s.box([-13, -10, 0], [13, 10, 9], GREY);
    if (d > 0.2) s.box([-13, -10, 9], [13, 10, 9 + d], ADD);
    s.arrow([0, 0, 10 + d], [0, 0, 18 + d]);
  },
  thick: (t, s) => {
    ground(s);
    const d = 7 * span(t, 0.2, 0.75);
    const wave = (x: number) => 9 + 3 * Math.sin(x / 6);
    const xs = Array.from({ length: 13 }, (_, i) => -18 + i * 3);
    if (d < 0.2) for (let i = 0; i + 1 < xs.length; i++) s.face([[xs[i], -10, wave(xs[i])], [xs[i + 1], -10, wave(xs[i + 1])], [xs[i + 1], 10, wave(xs[i + 1])], [xs[i], 10, wave(xs[i])]], PICK, { flat: true, edge: false });
    else s.prism([...xs.map((x) => [x, -10, wave(x)] as V), ...[...xs].reverse().map((x) => [x, -10, wave(x) + d] as V)], [0, 20, 0], ADD, { round: (i) => i !== xs.length - 1 && i !== 2 * xs.length - 1 });
  },
  offsetEdge: (t, s) => {
    ground(s);
    const d = 12 * span(t, 0.15, 0.75);
    s.box([-14, -11, 0], [14, 11, 8], GREY);
    s.line([-14, -11, 8.05], [14, -11, 8.05], PICK, false, 2.8);
    s.line([-14, -11 + d, 8.05], [14, -11 + d, 8.05], "#fff", true, 2);
    if (d > 2) s.arrow([0, -10, 8.1], [0, -11.5 + d, 8.1]);
  },
  thread: (t, s) => {
    ground(s);
    s.cyl([0, 0], 8, 0, 24, GREY);
    const turns = 5 * span(t, 0.1, 0.8);
    const pts: V[] = [];
    for (let a = 0; a <= turns * 360; a += 12) pts.push(turn([8.25, 0, 3 + (a / 360) * 3.8], a));
    // (Only the half that faces us: the rest is behind the bar.)
    for (let i = 0; i + 1 < pts.length; i++) if (dot(unit([pts[i][0], pts[i][1], 0]), EYE) > -0.05) s.line(pts[i], pts[i + 1], ADD, false, 2.4);
  },
  union: combine("union"),
  subtract: combine("subtract"),
  intersect: combine("intersect"),
  split: (t, s) => {
    ground(s);
    const p = span(t, 0.1, 0.45);
    const gap = 6 * span(t, 0.5, 0.85);
    s.box([-14 - gap, -9, 0], [0 - gap, 9, 14], GREY);
    s.box([0 + gap, -9, 0], [14 + gap, 9, 14], gap > 0.2 ? ADD : GREY);
    if (gap < 5.5) s.face([[0, -14, lerp(34, -2, p)], [0, 14, lerp(34, -2, p)], [0, 14, lerp(52, 16, p)], [0, -14, lerp(52, 16, p)]], BLUE, { flat: true, alpha: 0.45, layer: 3 });
  },
  move: (t, s) => {
    ground(s);
    const p = span(t, 0.1, 0.6);
    const r = span(t, 0.55, 0.9);
    s.path(rect(-17, -6, -5, 6, 0.1), "#fff", true, true);
    s.moved((q) => add(turn(q, 40 * r), [-11 + 20 * p, 0, 0]), () => s.box([-6, -6, 0], [6, 6, 11], GREY));
    if (r < 0.05) s.arrow([-11 + 20 * p, 0, 13], [-2 + 20 * p, 0, 13]);
  },
  translate: (t, s) => {
    ground(s);
    const p = span(t, 0.12, 0.75);
    s.path(rect(-18, -6, -6, 6, 0.1), "#fff", true, true);
    s.box([-18 + 24 * p, -6, 0], [-6 + 24 * p, 6, 11], GREY);
    s.arrow([-12, -9, 0], [14, -9, 0]);
  },
  rotate: (t, s) => {
    ground(s);
    const a = 270 * span(t, 0.1, 0.8);
    s.line([0, 0, -3], [0, 0, 24], BLUE, true);
    s.moved((q) => turn(q, a), () => s.box([4, -5, 0], [16, 5, 9], GREY));
  },
  mirror: (t, s) => {
    ground(s);
    const p = span(t, 0.2, 0.7);
    s.face([[0, -14, 0], [0, 14, 0], [0, 14, 22], [0, -14, 22]], BLUE, { flat: true, alpha: 0.35, layer: 3 });
    const part = () => s.prism([[4, -8, 0], [16, -8, 0], [16, -8, 6], [9, -8, 14], [4, -8, 14]], [0, 16, 0], GREY);
    part();
    if (p > 0.02) s.moved((q) => [-q[0], q[1], q[2]], () => s.prism([[4, -8, 0], [16, -8, 0], [16, -8, 6], [9, -8, 14], [4, -8, 14]], [0, 16, 0], ADD, { alpha: p }));
  },
  linear: copies(false),
  circular: copies(true),
  pattern: copies(false),
  scale: (t, s) => {
    ground(s);
    const k = lerp(1, 1.7, span(t, 0.15, 0.75));
    const b0: V[] = rect(-7, -6, 7, 6, 0);
    s.path(b0, "#fff", true, true);
    s.path(b0.map((q) => add(q, [0, 0, 8])), "#fff", true, true);
    for (const q of b0) s.line(q, add(q, [0, 0, 8]), "#fff", true);
    s.box([-7 * k, -6 * k, 0], [7 * k, 6 * k, 8 * k], k > 1.02 ? ADD : GREY, { alpha: k > 1.02 ? 0.85 : 1, layer: -1 });
  },
  plane: (t, s) => {
    ground(s);
    const z = lerp(10.1, 22, span(t, 0.15, 0.75));
    s.box([-12, -9, 0], [12, 9, 10], GREY);
    s.face(rect(-17, -13, 17, 13, z), BLUE, { flat: true, alpha: 0.45, layer: 3 });
    s.path(rect(-17, -13, 17, 13, z), PICK, false, true, 1.6, 4);
  },
  axis: (t, s) => {
    ground(s);
    s.cyl([0, 0], 8, 0, 16, GREY);
    const k = span(t, 0.15, 0.7);
    s.line([0, 0, 8 - 20 * k], [0, 0, 8 + 22 * k], BLUE, true, 2.2, 6);
  },
  project: (t, s) => {
    ground(s);
    const z = lerp(26, 10.1, span(t, 0.15, 0.7));
    s.box([-14, -11, 0], [14, 11, 10], GREY);
    s.path(circle([0, 0], 6, 26, 24), "#fff", false, true, 2);
    if (z < 25.5) {
      s.path(circle([0, 0], 6, z, 24), ADD, z > 10.2, true, 2.2);
      for (const a of [0, 120, 240]) s.line(turn([6, 0, 26], a), turn([6, 0, z], a), "#fff", true, 1);
    }
  },
  section: (t, s) => {
    ground(s);
    const x = lerp(15, -4, span(t, 0.12, 0.75));
    s.box([-14, -10, 0], [x, 10, 14], GREY);
    s.face([[x, -10, 0], [x, 10, 0], [x, 10, 14], [x, -10, 14]], "#bd8496", { flat: true, layer: 1 });
    s.face([[x, -15, -2], [x, 15, -2], [x, 15, 20], [x, -15, 20]], BLUE, { flat: true, alpha: 0.3, layer: 3 });
  },
  measure: (t, s) => {
    ground(s);
    s.box([-15, -8, 0], [15, 8, 10], GREY);
    const k = span(t, 0.15, 0.6);
    const [a, b]: V[] = [[-15, -11, 10], [-15 + 30 * k, -11, 10]];
    s.line(a, b, PICK, false, 2.2, 6);
    s.line([-15, -8, 10], [-15, -12.5, 10], PICK, false, 1.4, 6);
    if (k > 0.98) {
      s.line([15, -8, 10], [15, -12.5, 10], PICK, false, 1.4, 6);
      s.text([0, -11, 10], "30 mm", PICK);
    }
  },
  delete: (t, s) => {
    ground(s);
    const p = span(t, 0.2, 0.75);
    s.box([-15, -8, 0], [-2, 8, 12], GREY);
    if (p < 1) s.cyl([8, 0], 7, 0, 14, CUT, { alpha: 1 - p });
  },
  color: (t, s) => {
    ground(s);
    const hues = [GREY, "#e0734f", "#5b9bd5", "#6cc070"];
    s.box([-12, -9, 0], [12, 9, 14], hues[Math.min(3, Math.floor(t * 4.2))]);
  },
  opacity: (t, s) => {
    ground(s);
    s.cyl([0, 0], 5, 0, 12, "#e0734f");
    s.box([-12, -9, 0], [12, 9, 14], GREY, { alpha: lerp(1, 0.25, span(t, 0.15, 0.75)), layer: 2 });
  },
  wrap: (t, s) => {
    ground(s);
    s.cyl([0, 0], 10, 0, 22, GREY);
    // A band drawn flat, laid round the bar.
    const k = span(t, 0.12, 0.78);
    const n = 12;
    for (let i = 0; i < n; i++) {
      const u = (i / n - 0.5) * 20;
      const flatAt = (x: number, z: number): V => [10.3 + 0, x, z];
      const round = (x: number, z: number): V => turn([10.3, 0, z], (x / 10.3) * (180 / Math.PI));
      const at = (x: number, z: number): V => {
        const [a, b] = [flatAt(x, z), round(x, z)];
        return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), z];
      };
      s.face([at(u, 8), at(u + 20 / n, 8), at(u + 20 / n, 14), at(u, 14)], k > 0.95 ? ADD : PICK, { flat: true, edge: false, layer: 2 });
    }
  },
  fillToPlane: (t, s) => {
    ground(s);
    const d = span(t, 0.15, 0.75);
    const wave = (x: number) => 15 + 3 * Math.sin(x / 5);
    const xs = Array.from({ length: 13 }, (_, i) => -18 + i * 3);
    if (d > 0.02) s.prism([...xs.map((x) => [x, -9, wave(x)] as V), [18, -9, wave(18) - 14 * d], [-18, -9, wave(-18) - 14 * d]], [0, 18, 0], ADD, { round: (i) => i < xs.length - 1 });
    else for (let i = 0; i + 1 < xs.length; i++) s.face([[xs[i], -9, wave(xs[i])], [xs[i + 1], -9, wave(xs[i + 1])], [xs[i + 1], 9, wave(xs[i + 1])], [xs[i], 9, wave(xs[i])]], PICK, { flat: true, edge: false });
  },
  replace: (t, s) => {
    ground(s);
    const k = span(t, 0.2, 0.75);
    // The block's top taken up to a slanting plane.
    s.prism([[-14, -9, 0], [14, -9, 0], [14, -9, 10 + 8 * k], [-14, -9, 10]], [0, 18, 0], GREY);
    s.face([[-18, -12, 10], [18, -12, 20], [18, 12, 20], [-18, 12, 10]], BLUE, { flat: true, alpha: 0.35, layer: 3 });
  },
  connect: (t, s) => {
    ground(s);
    const k = span(t, 0.15, 0.75);
    s.cyl([-13, 0], 6, 0, 10, GREY);
    s.cyl([13, 0], 6, 0, 10, GREY);
    if (k > 0.02) s.box([-13, -3, 3], [-13 + 26 * k, 3, 7], ADD, { layer: -1 });
  },
};
/** Tools that go by another's picture. */
const SAME: Record<string, string> = { offsetFromEdge: "offsetEdge", offset: "plane", planePerp: "plane", planeEdge: "plane", patl: "linear", patc: "circular", moveBody: "move", moveVertex: "move", projs: "project", proje: "project", deleteBody: "delete", fillNetwork: "thick", thicken: "thick" };

/** The picture for a tool's button, by the id its key ends with ("v-modify-fillet": fillet). */
export function demoFor(key: string): Demo | null {
  const parts = key.split("-");
  for (let n = 1; n <= Math.min(2, parts.length); n++) {
    const id = parts.slice(-n).join("-");
    const d = DEMOS[SAME[id] ?? id];
    if (d) return d;
  }
  return null;
}

/** One tool's picture at time t (0 to 1), drawn into a canvas of its own size (for looking at them all: the console's `sg`). */
export function drawDemo(id: string, t: number, canvas: HTMLCanvasElement, zoom = 2.6): boolean {
  const demo = demoFor(id);
  if (!demo) return false;
  const s = new Scene();
  demo(t, s);
  draw(canvas.getContext("2d")!, s, canvas.width, canvas.height, zoom);
  return true;
}

// ------------------------------------------------------------------ the window

const W = 176;
const H = 132;
const LOOP_MS = 2600;
const WAIT_MS = 380;

let box: HTMLDivElement | null = null;
let canvas: HTMLCanvasElement | null = null;
let over: HTMLElement | null = null;
let timer = 0;
let frame = 0;

function hide(): void {
  clearTimeout(timer);
  cancelAnimationFrame(frame);
  over = null;
  if (box) box.hidden = true;
}

function show(el: HTMLElement, demo: Demo, name: string): void {
  if (!box) {
    box = document.createElement("div");
    box.className = "tool-demo";
    canvas = document.createElement("canvas");
    box.append(canvas, document.createElement("span"));
    document.body.append(box);
  }
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas!.width = W * dpr;
  canvas!.height = H * dpr;
  canvas!.style.width = `${W}px`;
  canvas!.style.height = `${H}px`;
  (box.lastElementChild as HTMLElement).textContent = name;
  box.hidden = false;
  // Over the button, or under it where there is no room; never off the screen.
  const r = el.getBoundingClientRect();
  const bw = box.offsetWidth;
  const bh = box.offsetHeight;
  const x = Math.max(8, Math.min(window.innerWidth - bw - 8, r.left + r.width / 2 - bw / 2));
  const above = r.top - bh - 10;
  box.style.left = `${Math.round(x)}px`;
  box.style.top = `${Math.round(above >= 8 ? above : Math.min(window.innerHeight - bh - 8, r.bottom + 10))}px`;
  const g = canvas!.getContext("2d")!;
  const t0 = performance.now();
  const tick = () => {
    if (over !== el || !el.isConnected) return hide();
    const s = new Scene();
    demo(((performance.now() - t0) % LOOP_MS) / LOOP_MS, s);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(g, s, W, H, 2.6);
    frame = requestAnimationFrame(tick);
  };
  cancelAnimationFrame(frame);
  tick();
}

if (typeof document !== "undefined") {
  document.addEventListener(
    "pointerover",
    (e) => {
      if (e.pointerType === "touch" || !settings.value.toolDemos) return;
      const el = (e.target as Element | null)?.closest?.<HTMLElement>(".sn-word[data-key], .quick-action[data-tool]") ?? null;
      if (el === over) return;
      hide();
      if (!el) return;
      const demo = demoFor(el.dataset.tool ?? el.dataset.key ?? "");
      if (!demo) return;
      over = el;
      // (Its name: a round button's own; a word of the line's, the tool's name without its key's letter.)
      const name = el.getAttribute("aria-label") ?? (el as HTMLElement & { word?: { label?: string } }).word?.label ?? "";
      timer = window.setTimeout(() => over === el && show(el, demo, name || (el.textContent ?? "").replace(/[▾›]/g, "").trim()), WAIT_MS);
    },
    true,
  );
  // A press on the tool: it is being used - the picture goes.
  document.addEventListener("pointerdown", hide, true);
  window.addEventListener("blur", hide);
}
