// Sketches put onto a body's faces: Project as Edge (the curves drawn onto the
// faces they land on, the faces split along them) and Wrap & Emboss (a sketch's
// shapes wrapped round a round face, raised from it or sunk into it).

import { assembleWire, cast, draw, getOC, makeBSplineApproximation, makeCompound, makeLine, makeVertex, type Drawing, type Edge, type Face, type Shape3D } from "replicad";
import type { Vec3 } from "../doc/types";
import { add, cross, dist, dot, len, norm, scale, sub } from "../geom";
import { cylinderOf } from "./faceEdit";
import { measureVolume, quickVolume } from "./ocFree";
import { subShapes, validNow } from "./health";

const tup = (v: { toTuple(): number[] }) => v.toTuple() as Vec3;

type Src = { face: Face; normal: Vec3 }[];

/** A body's size: its bounding box's diagonal, and its middle. */
function sizeOf(body: Shape3D): { d: number; c: Vec3 } {
  const bb = body.boundingBox;
  const c = bb.center as unknown as number[];
  return { d: Math.hypot(bb.width, bb.height, bb.depth), c: [c[0], c[1], c[2]] };
}

/**
 * Project as Edge: curves (a sketch's outlines, or edges) drawn onto the body
 * along a direction, the faces split along them. Which of the lines found are
 * kept is `keep`'s to say (those seen from the sketch, those on one face).
 * Nothing else changes: the new edges are there to push, pull, fillet or
 * sketch from.
 */
export function imprint(body: Shape3D, curves: Edge[], dir: Vec3, keep: (e: Edge) => boolean): Shape3D {
  const oc = getOC();
  const { d: D, c: mid } = sizeOf(body);
  const n = norm(dir);
  const kept: Edge[] = [];
  const progress = new oc.Message_ProgressRange();
  const sec = new oc.BRepAlgoAPI_Section();
  try {
    // Each curve swept both ways through the whole body: where those walls cross the body's faces.
    const walls = curves.map((e) => {
      const far = D + dist(tup(e.pointAt(0.5)), mid) + 1;
      const v = new oc.gp_Vec(n[0] * 2 * far, n[1] * 2 * far, n[2] * 2 * far);
      const pr = new oc.BRepPrimAPI_MakePrism(e.clone().translate(scale(n, -far)).wrapped, v, false, true);
      try {
        return cast(pr.Shape());
      } finally {
        pr.delete();
        v.delete();
      }
    });
    sec.Init1(body.wrapped);
    sec.Init2(makeCompound(walls as never).wrapped);
    sec.Build(progress);
    const cut = cast(sec.Shape());
    for (const e of "edges" in cut ? (cut.edges as Edge[]) : []) if (keep(e)) kept.push(e);
  } finally {
    sec.delete();
    progress.delete();
  }
  if (!kept.length) throw new Error("Nothing lands on the body's faces seen from there");
  return splitFaces(body, kept);
}

/** The lines seen from a sketch's plane (through o, square to n): not on the far side, nor behind other faces. */
export function seenFrom(body: Shape3D, o: Vec3, n: Vec3): (e: Edge) => boolean {
  const eps = Math.max(1e-4, sizeOf(body).d * 1e-5);
  return (e) => seen(e, o, norm(n), body, eps);
}

/** The lines on one face. */
export function onFace(body: Shape3D, F: Face): (e: Edge) => boolean {
  const oc = getOC();
  const eps = Math.max(1e-4, sizeOf(body).d * 1e-5);
  return (e) => {
    const ds = new oc.BRepExtrema_DistShapeShape(makeVertex(tup(e.pointAt(0.5))).wrapped, F.wrapped);
    try {
      return ds.IsDone() && ds.Value() < eps;
    } finally {
      ds.delete();
    }
  };
}

/**
 * Whether an edge is seen from the sketch's plane: nothing of the body between
 * them along the normal (a step just off the edge towards the plane is in the
 * open, and so is the way on to the plane).
 */
function seen(e: Edge, o: Vec3, n: Vec3, body: Shape3D, eps: number): boolean {
  const oc = getOC();
  const pm = tup(e.pointAt(0.5));
  const h = dot(sub(pm, o), n);
  if (Math.abs(h) < 2 * eps) return true;
  const sg = Math.sign(h);
  const q = sub(pm, scale(n, sg * eps));
  const pp = sub(pm, scale(n, h - sg * eps));
  const seg = makeLine(q, pp);
  const ds = new oc.BRepExtrema_DistShapeShape(seg.wrapped, body.wrapped);
  try {
    if (!(ds.IsDone() && ds.Value() > eps * 0.05)) return false;
  } finally {
    ds.delete();
  }
  // Run all the way inside the body, it's hidden too: the distance measured is
  // to the faces round it, not 0 (a circle drawn on a block's top went through
  // onto its bottom). Its middle inside, then.
  // (Asked of each solid: of the body as a whole - a compound once a hole or a rounding has been made in it - the
  // kernel never says "inside", and a circle drawn on a plate's top went through onto its bottom.)
  const mid = makeVertex(scale(add(q, pp), 0.5));
  try {
    for (const solid of subShapes(body, "SOLID")) {
      const at = new oc.BRepExtrema_DistShapeShape();
      try {
        at.LoadS1(solid);
        at.LoadS2(mid.wrapped);
        at.Perform();
        if (at.IsDone() && at.InnerSolution()) return false;
      } finally {
        at.delete();
      }
    }
    return true;
  } finally {
    mid.delete();
  }
}

/** A line drawn on a body (Body draw): its points as drawn - on the body's faces, or near them. */
export interface DrawnLine {
  pts: Vec3[];
  closed: boolean;
}

/**
 * Body draw: lines drawn over a body's faces laid onto them exactly, and the faces split along them - a loop drawn
 * round a patch makes the patch a face of its own (to push, pull, colour or delete), across as many faces as it
 * goes over. Each line is followed by a narrow ribbon standing square to the faces under it, and the body is cut with
 * the ribbons as Split cuts it with a plane: where a ribbon goes through the faces is the line, on them, made by the
 * cut itself. Lines that meet end to end are one (a line cut at a corner, at an edge of the body); a line that
 * splits nothing off (one that ends inside a face) leaves the faces as they were.
 */
export function drawOnto(body: Shape3D, drawn: DrawnLine[]): Shape3D {
  const oc = getOC();
  const { d: D } = sizeOf(body);
  const lines = endToEnd(drawn, D * 1e-6);
  /** Each line's ribbon to be: its pieces' places on the faces and ways square to them, and how wide it is. */
  const plans: { pieces: { P: Vec3[]; n: Vec3[] }[]; h: number }[] = [];
  const ds = new oc.BRepExtrema_DistShapeShape();
  const gp = new oc.BRepGProp_Face(false);
  const pnt = new oc.gp_Pnt();
  const vec = new oc.gp_Vec();
  const progress = new oc.Message_ProgressRange();
  // The nearest place on the body's skin (to the solid itself, a point inside it is at no distance at all: a loop
  // drawn on a block's top, the block made taller after, was nowhere).
  const skin = makeCompound(subShapes(body, "SHELL").map((sh) => cast(sh)) as never);
  let alongEdges = 0;
  try {
    ds.LoadS1(skin.wrapped);
    for (const line of lines) {
      const L = polyLength(line.pts, line.closed);
      if (!(L > D * 1e-5) || line.pts.length < 2) continue;
      // Close enough together that the line between two of them is on the faces to well within the ribbon's width.
      const step = Math.min(Math.max(L / 300, D / 3000), D / 150);
      // (Wide enough to go through the faces where it turns over an edge: a ribbon a step and a quarter wide, turned
      // round a block's upright edge, came out of the cut as faces the kernel called broken.)
      const h = Math.max(step * 2.5, D * 3e-4);
      const samples = resample3(line.pts, line.closed, step);
      // Each: the nearest place on the body, and which way is square to the face there.
      const P: Vec3[] = [];
      const N: (Vec3 | null)[] = [];
      /** The face each is on (null: on an edge or a corner), and the place drawn it came from. */
      const F: ({ IsSame(o: unknown): boolean } | null)[] = [];
      const Q: Vec3[] = [];
      for (const q of samples) {
        const v = makeVertex(q);
        try {
          ds.LoadS2(v.wrapped);
          if (!ds.Perform(progress) || ds.NbSolution() < 1) continue;
          const p = ds.PointOnShape1(1);
          P.push([p.X(), p.Y(), p.Z()]);
          p.delete();
          const sup = ds.SupportOnShape1(1);
          let n: Vec3 | null = null;
          if (sup.ShapeType() === oc.TopAbs_ShapeEnum.TopAbs_FACE) {
            const { u, v: w } = ds.ParOnFaceS1(1, 0, 0);
            gp.Load(oc.TopoDS.Face(sup));
            gp.Normal(u, w, pnt, vec);
            const m = vec.Magnitude();
            if (m > 1e-12) n = [vec.X() / m, vec.Y() / m, vec.Z() / m];
          }
          // (On an edge or a corner of the body: as its neighbours along the line.)
          N.push(n);
          F.push(n ? (oc.TopoDS.Face(sup) as never) : null);
          Q.push(q);
        } finally {
          v.delete();
        }
      }
      // (All of it along the body's edges - from one corner to another round a face, or across the open between them:
      // nothing to cut, said by no one.)
      if (P.length >= 2 && !N.some(Boolean)) alongEdges++;
      if (P.length < 2 || !N.some(Boolean)) continue;
      // Where the line goes from one face onto the next, the place on the edge between them is put in. (Drawn a hair
      // inside the body round a corner - as close as a drawing goes - the nearest places on the faces either side
      // of it jumped past the corner, and the ribbon went inside it: its cut never met the edge, the loop split
      // nothing.)
      for (let i = P.length - 2; i >= 0; i--) {
        const [f1, f2] = [F[i], F[i + 1]];
        if (!f1 || !f2 || f1.IsSame(f2)) continue;
        const at = onSharedEdge(f1, f2, scale(add(Q[i], Q[i + 1]), 0.5));
        if (!at) continue;
        P.splice(i + 1, 0, at);
        N.splice(i + 1, 0, null);
        F.splice(i + 1, 0, null);
        Q.splice(i + 1, 0, at);
      }
      // (As found, before they are eased over the body's edges: where a loop's halves can meet - see below.)
      const raw = N.slice();
      for (let i = 0; i < N.length; i++) {
        if (N[i]) continue;
        let a = i - 1;
        while (a >= 0 && !N[a]) a--;
        let b = i + 1;
        while (b < N.length && !N[b]) b++;
        const nn = a >= 0 && b < N.length ? norm(add(N[a]!, N[b]!)) : (N[a >= 0 ? a : b] as Vec3);
        N[i] = Number.isFinite(nn[0]) ? nn : (N[a >= 0 ? a : b] as Vec3);
      }
      // One way all along (a face's own way out flips where the line goes onto a face turned the other way).
      for (let i = 1; i < N.length; i++) if (dot(N[i]!, N[i - 1]!) < 0) N[i] = scale(N[i]!, -1);
      // A line not closed goes on a little past its ends: one drawn to an edge of the body reaches it (else its cut
      // stopped a hair short, and split nothing off). Past an edge it is in the open; the rest is taken off again.
      if (!line.closed && P.length >= 2) {
        const more = 3 * h;
        const out = (a: Vec3, b: Vec3): Vec3 => {
          const d = sub(a, b);
          const l = len(d);
          return l > 1e-12 ? add(a, scale(d, more / l)) : a;
        };
        P.unshift(out(P[0], P[1]));
        N.unshift(N[0]);
        P.push(out(P[P.length - 1], P[P.length - 2]));
        N.push(N[N.length - 1]);
      }
      // Over a sharp edge of the body the way square to the faces turns at once (a box's top to its front): the ribbon
      // turned within one step stood almost along the faces there, and cut slivers and pieces off. Eased over a few
      // ribbon widths either side, it leans across the edge instead, through both faces.
      {
        const w = Math.max(2, Math.ceil((3 * h) / step));
        const n = N.length;
        const was = N.slice() as Vec3[];
        for (let i = 0; i < n; i++) {
          let sum: Vec3 = [0, 0, 0];
          for (let j = i - w; j <= i + w; j++) {
            const k = line.closed ? ((j % n) + n) % n : Math.max(0, Math.min(n - 1, j));
            sum = add(sum, was[k]);
          }
          const m = len(sum);
          N[i] = m > 1e-9 ? scale(sum, 1 / m) : was[i];
        }
      }
      // A loop in two halves (each ribbon open: their ends meet where the halves do) - meeting on a face, away from
      // the body's edges. (Met on an edge - where a drawn line's pieces begin and end - neither half's cut quite
      // reached it, and the loop split nothing.)
      const runs: number[][] = [];
      const idx = P.map((_, i) => i);
      if (line.closed && P.length >= 6) {
        const n = P.length;
        const w = Math.max(2, Math.ceil((4 * h) / step));
        const steady = idx.filter((i) => {
          const a = raw[i];
          if (!a) return false;
          for (let j = i - w; j <= i + w; j++) {
            const b = raw[((j % n) + n) % n];
            if (!b || Math.abs(dot(a, b)) < Math.cos((10 * Math.PI) / 180)) return false;
          }
          return true;
        });
        let [a, b] = [0, Math.floor(n / 2)];
        let best = -1;
        const st = new Set(steady);
        for (const i of steady) {
          // The steady place nearest half way round from i.
          for (let d = 0; d < n / 2; d++) {
            const j = [(i + Math.floor(n / 2) + d) % n, (i + Math.floor(n / 2) - d + n) % n].find((k) => st.has(k) && k !== i);
            if (j === undefined) continue;
            const apart = Math.min((j - i + n) % n, (i - j + n) % n);
            if (apart > best) ([a, b] = [Math.min(i, j), Math.max(i, j)]), (best = apart);
            break;
          }
          if (best >= Math.floor(n / 2) - 1) break;
        }
        runs.push(idx.slice(a, b + 1), [...idx.slice(b), ...idx.slice(0, a + 1)]);
      } else runs.push(idx);
      // (A loop's halves one band, sewn where they meet: as two bands side by side, the cut along one was not joined
      // to the cut along the other and the loop split nothing.)
      plans.push({ pieces: runs.map((run) => ({ P: run.map((i) => P[i]), n: run.map((i) => N[i]!) })), h });
    }
    // Cut, and checked: a body the kernel calls broken is cut again with wider ribbons (where a line turns tightly
    // over an edge, a narrow one can twist too much to go through the faces cleanly).
    for (const wider of [1, 2, 4]) {
      const bands = plans.map((pl) => ribbon(pl.pieces, pl.h * wider, progress)).filter((r): r is Shape3D => !!r);
      if (!bands.length) break;
      const out = cutAlong(body, bands);
      if (validNow(out.wrapped)) return out;
    }
  } finally {
    ds.delete();
    gp.delete();
    pnt.delete();
    vec.delete();
    progress.delete();
    skin.delete();
  }
  if (!plans.length && alongEdges) return body;
  if (!plans.length) throw new Error("The lines drawn aren't on the body's faces any more");
  throw new Error("The lines drawn couldn't be laid onto the faces cleanly - try them a little further from the body's edges");
}

/**
 * The body cut with the ribbons: its faces split where they go through them (each ribbon a tool of its own - a
 * loop's two halves meet end to end), then the ribbons' pieces left inside it taken out again. (Cut with edges
 * laid on the faces instead, the faces were split as well, but a loop of two curves took ten seconds.)
 */
function cutAlong(body: Shape3D, bands: Shape3D[]): Shape3D {
  const oc = getOC();
  const sp = new oc.BRepAlgoAPI_Splitter();
  const args = new oc.NCollection_List_TopoDS_Shape();
  const tools = new oc.NCollection_List_TopoDS_Shape();
  const progress = new oc.Message_ProgressRange();
  try {
    args.Append(body.wrapped);
    for (const b of bands) tools.Append(b.wrapped);
    // (The body as it was is an earlier step's, kept: the kernel works on copies of what it changes.)
    sp.SetNonDestructive(true);
    sp.SetArguments(args);
    sp.SetTools(tools);
    sp.Build(progress);
    const solids = sp.IsDone() ? subShapes(cast(sp.Shape()) as Shape3D, "SOLID") : [];
    if (solids.length !== 1) throw new Error("The faces couldn't be split along the lines drawn");
    return withoutInner(solids[0]);
  } finally {
    sp.delete();
    args.delete();
    tools.delete();
    progress.delete();
  }
}

/** Lines that meet end to end as one (and closed, if they come round to where they began). */
function endToEnd(lines: DrawnLine[], tol: number): DrawnLine[] {
  const open = lines.filter((l) => !l.closed && l.pts.length >= 2).map((l) => l.pts.slice());
  const out: DrawnLine[] = lines.filter((l) => l.closed);
  while (open.length) {
    let run = open.shift()!;
    for (let grown = true; grown; ) {
      grown = false;
      for (let i = 0; i < open.length; i++) {
        const o = open[i];
        const [a, b] = [run[0], run[run.length - 1]];
        const [c, d] = [o[0], o[o.length - 1]];
        let joined: Vec3[] | null = null;
        if (dist(b, c) <= tol) joined = [...run, ...o.slice(1)];
        else if (dist(b, d) <= tol) joined = [...run, ...o.slice(0, -1).reverse()];
        else if (dist(a, d) <= tol) joined = [...o, ...run.slice(1)];
        else if (dist(a, c) <= tol) joined = [...o.slice(1).reverse(), ...run];
        if (!joined) continue;
        run = joined;
        open.splice(i, 1);
        grown = true;
        break;
      }
    }
    const closed = run.length > 3 && dist(run[0], run[run.length - 1]) <= tol;
    out.push({ pts: closed ? run.slice(0, -1) : run, closed });
  }
  return out;
}

/**
 * A solid without its inner faces (a cutting tool's pieces, left in it as faces of nothing) and its faces without
 * edges that end in them (a line drawn that split nothing off, the bit of one past where it met an edge): its
 * skin, closed. (An edge in the middle of a face counts as a hole in the body - it isn't closed there.)
 */
function withoutInner(solid: unknown): Shape3D {
  const oc = getOC();
  const INTERNAL = oc.TopAbs_Orientation.TopAbs_INTERNAL;
  const b = new oc.TopoDS_Builder();
  const out = new oc.TopoDS_Solid();
  b.MakeSolid(out);
  const shells = new oc.TopExp_Explorer(solid as never, oc.TopAbs_ShapeEnum.TopAbs_SHELL, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  try {
    for (; shells.More(); shells.Next()) {
      const sh = shells.Current();
      if (sh.Orientation() === INTERNAL) continue;
      const shell = new oc.TopoDS_Shell();
      b.MakeShell(shell);
      let n = 0;
      const faces = new oc.TopExp_Explorer(sh, oc.TopAbs_ShapeEnum.TopAbs_FACE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
      for (; faces.More(); faces.Next()) {
        const f = faces.Current();
        if (f.Orientation() === INTERNAL) continue;
        b.Add(shell, withoutLoose(f) as never);
        n++;
      }
      faces.delete();
      if (!n) continue;
      shell.Closed(true);
      b.Add(out, shell);
    }
  } finally {
    shells.delete();
  }
  return cast(out) as Shape3D;
}

/** The place on an edge two faces share nearest a point (null: they share none). */
function onSharedEdge(f1: unknown, f2: unknown, near: Vec3): Vec3 | null {
  const oc = getOC();
  const edgesOf = (f: unknown) => {
    const out: { IsSame(o: unknown): boolean }[] = [];
    const ex = new oc.TopExp_Explorer(f as never, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    for (; ex.More(); ex.Next()) out.push(ex.Current() as never);
    ex.delete();
    return out;
  };
  const other = edgesOf(f2);
  const shared = edgesOf(f1).filter((e) => other.some((o) => e.IsSame(o)));
  if (!shared.length) return null;
  const v = makeVertex(near);
  let best: Vec3 | null = null;
  let bd = Infinity;
  try {
    for (const e of shared) {
      const ds = new oc.BRepExtrema_DistShapeShape(e as never, v.wrapped);
      try {
        if (!ds.IsDone() || ds.NbSolution() < 1 || ds.Value() >= bd) continue;
        const p = ds.PointOnShape1(1);
        best = [p.X(), p.Y(), p.Z()];
        bd = ds.Value();
        p.delete();
      } finally {
        ds.delete();
      }
    }
  } finally {
    v.delete();
  }
  return best;
}

/** A face without the edges inside it that bound nothing (each the same face otherwise: its surface, its other edges). */
function withoutLoose(face: { Orientation(): unknown; Oriented(o: unknown): unknown }): unknown {
  const oc = getOC();
  const INTERNAL = oc.TopAbs_Orientation.TopAbs_INTERNAL;
  const FORWARD = oc.TopAbs_Orientation.TopAbs_FORWARD;
  const fwd = face.Oriented(FORWARD) as { EmptyCopied(): unknown };
  const edgesOf = (w: unknown) => {
    const out: { Orientation(): unknown }[] = [];
    const ex = new oc.TopExp_Explorer(w as never, oc.TopAbs_ShapeEnum.TopAbs_EDGE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
    for (; ex.More(); ex.Next()) out.push(ex.Current() as never);
    ex.delete();
    return out;
  };
  const wires: { w: { Oriented(o: unknown): { EmptyCopied(): unknown }; Orientation(): unknown }; edges: { Orientation(): unknown }[] }[] = [];
  const wx = new oc.TopExp_Explorer(fwd as never, oc.TopAbs_ShapeEnum.TopAbs_WIRE, oc.TopAbs_ShapeEnum.TopAbs_SHAPE);
  for (; wx.More(); wx.Next()) {
    const w = wx.Current() as never as { Oriented(o: unknown): { EmptyCopied(): unknown }; Orientation(): unknown };
    wires.push({ w, edges: edgesOf(w.Oriented(FORWARD)) });
  }
  wx.delete();
  if (!wires.some((x) => x.edges.some((e) => e.Orientation() === INTERNAL))) return face;
  const b = new oc.TopoDS_Builder();
  const nf = fwd.EmptyCopied() as { Orientation(o?: unknown): unknown };
  for (const { w, edges } of wires) {
    const kept = edges.filter((e) => e.Orientation() !== INTERNAL);
    if (!kept.length) continue;
    const nw = w.Oriented(FORWARD).EmptyCopied() as { Orientation(o?: unknown): unknown; Closed(c: boolean): void };
    for (const e of kept) b.Add(nw as never, e as never);
    nw.Closed(true);
    nw.Orientation(w.Orientation());
    b.Add(nf as never, nw as never);
  }
  nf.Orientation(face.Orientation());
  return nf;
}

/**
 * A narrow band along the points, standing square to the faces (`n` at each): from h out to h in. In pieces, each
 * piece's points going on from where the one before ended (a loop's two halves: one band, round).
 */
export function ribbon(pieces: { P: Vec3[]; n: Vec3[] }[], h: number, progress: unknown): Shape3D | null {
  const oc = getOC();
  if (!pieces.length || pieces.some((x) => x.P.length < 2)) return null;
  const side = (s: number) =>
    assembleWire(
      pieces.map(({ P, n }) => {
        const q = P.map((p, i) => add(p, scale(n[i], s)));
        return q.length < 3 ? makeLine(q[0], q[q.length - 1]) : makeBSplineApproximation(q, { tolerance: h * 0.01, degMax: 3, degMin: 2 });
      }),
    );
  const a = side(h);
  const b = side(-h);
  const ts = new oc.BRepOffsetAPI_ThruSections(false, true, 1e-6);
  try {
    ts.AddWire(a.wrapped);
    ts.AddWire(b.wrapped);
    ts.CheckCompatibility(false);
    ts.Build(progress as never);
    if (!ts.IsDone()) return null;
    return cast(ts.Shape()) as Shape3D;
  } finally {
    ts.delete();
  }
}

function polyLength(pts: Vec3[], closed: boolean): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += dist(pts[i - 1], pts[i]);
  return closed && pts.length > 2 ? L + dist(pts[pts.length - 1], pts[0]) : L;
}

/** Evenly spaced points along a polyline (a closed one: round to its start, the start not repeated). */
function resample3(pts: Vec3[], closed: boolean, step: number): Vec3[] {
  const path = closed ? [...pts, pts[0]] : pts;
  const out: Vec3[] = [path[0]];
  let carry = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const d = dist(a, b);
    if (d < 1e-12) continue;
    let t = step - carry;
    while (t <= d) {
      out.push(add(a, scale(sub(b, a), t / d)));
      t += step;
    }
    carry = d - (t - step);
  }
  const last = path[path.length - 1];
  if (closed) {
    // (The last one, at the start again or just short of it, is the start.)
    if (out.length > 2 && dist(out[out.length - 1], out[0]) < step * 0.5) out.pop();
  } else if (dist(out[out.length - 1], last) > step * 0.3) out.push(last);
  else out[out.length - 1] = last;
  return out;
}

/** The body's faces split along edges lying on them (one solid still). */
function splitFaces(body: Shape3D, edges: Edge[]): Shape3D {
  const oc = getOC();
  const sp = new oc.BRepAlgoAPI_Splitter();
  const args = new oc.NCollection_List_TopoDS_Shape();
  const tools = new oc.NCollection_List_TopoDS_Shape();
  const progress = new oc.Message_ProgressRange();
  try {
    args.Append(body.wrapped);
    tools.Append(makeCompound(edges).wrapped);
    sp.SetArguments(args);
    sp.SetTools(tools);
    sp.Build(progress);
    if (!sp.IsDone()) throw new Error("The faces couldn't be split along the sketch");
    const out = cast(sp.Shape()) as Shape3D;
    const solids = out.constructor.name === "Solid" ? [out] : ((out as unknown as { solids?: Shape3D[] }).solids ?? []);
    if (solids.length !== 1) throw new Error("The faces couldn't be split along the sketch");
    return solids[0];
  } finally {
    sp.delete();
    args.delete();
    tools.delete();
    progress.delete();
  }
}

/**
 * Wrap & Emboss: the sketch's shapes wrapped round a round face, lengths kept
 * (a line along the sketch goes as far round the face), then raised from it
 * (height > 0) or sunk into it (height < 0) square to the face. The sketch is
 * on a plane along the face's axis (touching it, or anywhere beside it): where
 * the plane is nearest the axis is where the wrap starts from.
 */
export function wrapOnto(body: Shape3D, round: Face, src: Src, height: number): Shape3D {
  if (Math.abs(height) < 1e-6) throw new Error("Height is zero");
  const cy = cylinderOf(round);
  if (!cy) throw new Error("Wrap goes on a round face (a cylinder)");
  // (Towards the axis as far as it or past it: the shape squeezed to nothing there - a broken body, or none at all.)
  if (Math.sign(height) * cy.s < 0 && Math.abs(height) >= cy.r * (1 - 1e-6)) throw new Error(`Sunk ${Math.abs(height)} into a round face ${cy.r.toFixed(2).replace(/\.?0+$/, "")} in radius: make it less deep than that`);
  const oc = getOC();
  const ad = new oc.BRepAdaptor_Surface(round.wrapped, true);
  const cyl = ad.Cylinder();
  const pos = cyl.Position();
  const Loc: Vec3 = [pos.Location().X(), pos.Location().Y(), pos.Location().Z()];
  const X = norm([pos.XDirection().X(), pos.XDirection().Y(), pos.XDirection().Z()]);
  const Z = norm([pos.Direction().X(), pos.Direction().Y(), pos.Direction().Z()]);
  const r = cyl.Radius();
  ad.delete();
  // The way the face's U goes round (replicad turns a left-handed one round).
  const Y = cross(Z, X);
  const n = norm(src[0].normal);
  if (Math.abs(dot(n, Z)) > 1e-6) throw new Error("Draw the sketch on a plane along the round face's axis");
  const o = tup(src[0].face.center);
  // The plane's nearest point to the axis: where the wrap starts.
  let R0 = sub(o, Loc);
  R0 = sub(R0, scale(Z, dot(R0, Z)));
  // (Straight out from the axis to the plane, along its normal: not towards
  // the first shape, or a word centred on a mug's far side came out started
  // from its first letter's place, a quarter of the way round.)
  const side = dot(R0, n);
  if (Math.abs(side) > 1e-9) R0 = scale(n, Math.sign(side));
  else if (len(R0) < 1e-9) R0 = n;
  R0 = norm(R0);
  const T = cross(Z, R0);
  const theta0 = (Math.atan2(dot(R0, Y), dot(R0, X)) + 2 * Math.PI) % (2 * Math.PI);
  // Seen from outside the face, as it can only be read: a sketch facing in
  // towards the axis (drawn on a plane through the far side, looking out from
  // inside) is turned round, or its letters came out back to front.
  const across = dot(n, R0) < 0 ? -1 : 1;
  const map = (p: Vec3): [number, number] => [r * theta0 + across * dot(sub(p, Loc), T), dot(sub(p, Loc), Z)];

  const solids: Shape3D[] = [];
  for (const { face } of src) {
    const loops = [face.clone().outerWire(), ...face.clone().innerWires()].map((w) => chain(w.edges as Edge[]));
    const all = loops.flat().flatMap((e) => [0, 0.5, 1].map((t) => map(e.at(t))[0]));
    const [lo, hi] = [Math.min(...all), Math.max(...all)];
    if (hi - lo > 2 * Math.PI * r - 1e-6) throw new Error("The sketch is longer than the way round the face");
    const shift = lo < 0 ? 2 * Math.PI * r : 0;
    const m = (p: Vec3): [number, number] => {
      const q = map(p);
      return [q[0] + shift, q[1]];
    };
    const drawings = loops.map((loop) => loopDrawing(loop, m));
    let dr = drawings[0];
    for (const h of drawings.slice(1)) dr = dr.cut(h);
    const sk = dr.sketchOnFace(round, "original") as unknown as { faces?: () => Face; face?: () => Face };
    const onFace = sk.faces ? sk.faces() : sk.face!();
    solids.push(thicken(onFace, height, cy));
  }
  let out = body;
  for (const s of solids) out = (height > 0 ? out.fuse(s) : out.cut(s)) as Shape3D;
  return out;
}

type Run = { at: (t: number) => Vec3; kind: string };

/** A wire's edges one after another, each the way the loop goes. */
function chain(edges: Edge[]): Run[] {
  const left = edges.map((e) => ({ e, a: tup(e.startPoint), b: tup(e.endPoint) }));
  const out: Run[] = [];
  let end: Vec3 | null = null;
  while (left.length) {
    let i = 0;
    let flip = false;
    if (end) {
      let best = Infinity;
      left.forEach((x, k) => {
        const [da, db] = [dist(x.a, end!), dist(x.b, end!)];
        if (da < best) [best, i, flip] = [da, k, false];
        if (db < best) [best, i, flip] = [db, k, true];
      });
    }
    const { e, a, b } = left.splice(i, 1)[0];
    const at = (t: number) => tup(e.pointAt(flip ? 1 - t : t));
    out.push({ at, kind: e.geomType });
    end = flip ? a : b;
  }
  return out;
}

/** A loop in the unrolled face (lengths round it, heights along it): lines stay lines, circles circles. */
function loopDrawing(loop: Run[], m: (p: Vec3) => [number, number]): Drawing {
  let pen = draw(m(loop[0].at(0)));
  for (const run of loop) {
    const closed = dist(run.at(0), run.at(1)) < 1e-9;
    if (run.kind === "LINE") pen = pen.lineTo(m(run.at(1)));
    else if (run.kind === "CIRCLE") {
      if (closed) pen = pen.threePointsArcTo(m(run.at(0.5)), m(run.at(0.25))).threePointsArcTo(m(run.at(1)), m(run.at(0.75)));
      else pen = pen.threePointsArcTo(m(run.at(1)), m(run.at(0.5)));
    } else for (let k = 1; k <= 32; k++) pen = pen.lineTo(m(run.at(k / 32)));
  }
  return pen.close();
}

/** A face on the round face made solid: `height` out from it (away from the material) or into it. */
function thicken(face: Face, height: number, cy: { s: number }): Shape3D {
  const oc = getOC();
  // Away from the axis on a boss raised, or a hole sunk; towards it otherwise.
  const want = Math.sign(height) * cy.s;
  const make = (k: number): Shape3D | null => {
    const th = new oc.BRepOffsetAPI_MakeThickSolid();
    try {
      th.MakeThickSolidBySimple(face.wrapped, k);
      if (!th.IsDone()) return null;
      let s = cast(th.Shape()) as Shape3D;
      if (quickVolume(s) < 0) s = cast(s.wrapped.Reversed()) as Shape3D;
      return s;
    } catch {
      return null;
    } finally {
      th.delete();
    }
  };
  // Made both ways: the one away from the axis is the bigger (it lies further out). (Not
  // told by its centre of mass: a slab bent round an arc has that nearer the axis than it is.)
  const both = [make(Math.abs(height)), make(-Math.abs(height))];
  if (both[0] && both[1]) {
    const [a, b] = both.map((s) => measureVolume(s!));
    const outer = a > b ? both[0] : both[1];
    const inner = a > b ? both[1] : both[0];
    return want > 0 ? outer! : inner!;
  }
  throw new Error("The wrapped shape couldn't be made solid");
}
