// Raise and sink: faces picked on a body - a patch a 3D Sketch cut out of its faces, flat or curved, over its edges -
// moved out from it by a distance, or into it, as one piece.
//
// The patch's outline stays where it was drawn. Its raised copy is the patch moved out square to itself everywhere
// (round the outside of an edge it goes round, in a curve; where two of its faces meet in a corner, cut back to one
// another). Between the two, a freeform skin from each drawn edge to its copy - and where the outline crosses an edge
// of the body, a rounded corner piece closes the turn. All of it sewn onto the body along the drawn outline (sunk: the
// same, inwards: a pocket). Where it would run into the body elsewhere, it is put on (taken off) as a piece instead.

import { assembleWire, cast, getOC, makeCompound, makeVertex, measureArea, type Edge, type Face, type Shape3D } from "replicad";
import type { Vec3 } from "../doc/types";
import { add, dist, dot, norm, scale } from "../geom";
import { subShapes, validNow } from "./health";
import { quickVolume } from "./ocFree";
import { looseBox, sizeOf as looseSize } from "./faceEdit";

const tup = (v: { toTuple(): number[] }) => v.toTuple() as Vec3;

/** About how big a body is (the kernel's quick box: its exact one took most of a second on a body of curved faces). */
function sizeOf(s: Shape3D): number {
  return looseSize(s) || 1;
}

/** How far a point is from a shape. */
function distTo(s: { wrapped: unknown }, p: Vec3): number {
  const oc = getOC();
  const v = makeVertex(p);
  const ds = new oc.BRepExtrema_DistShapeShape(s.wrapped as never, v.wrapped);
  try {
    return ds.IsDone() ? ds.Value() : Infinity;
  } finally {
    ds.delete();
    v.delete();
  }
}

/**
 * Whether the body is round the outside of the edge the two faces share (a block's edge), not in a corner between them
 * (where a boss stands on a plate): going from the edge into face a, its way is away from face b's way out.
 */
function outward(e: Edge, fa: Face, fb: Face): boolean {
  const p = tup(e.pointAt(0.5));
  const along = norm(tup(e.tangentAt(0.5)));
  const na = norm(tup(fa.normalAt(p)));
  const nb = norm(tup(fb.normalAt(p)));
  let into = norm([na[1] * along[2] - na[2] * along[1], na[2] * along[0] - na[0] * along[2], na[0] * along[1] - na[1] * along[0]] as Vec3);
  // (Which way across the edge is into face a: the nearer to it, a little way along each.)
  const step = e.length * 0.02 + 1e-6;
  if (distTo(fa, add(p, scale(into, step))) > distTo(fa, add(p, scale(into, -step)))) into = scale(into, -1);
  return dot(into, nb) < 0;
}

/** The faces as one (open) shell, as they are joined on the body. */
function shellOf(faces: Face[]): unknown {
  const oc = getOC();
  const b = new oc.TopoDS_Builder();
  const shell = new oc.TopoDS_Shell();
  b.MakeShell(shell);
  for (const f of faces) b.Add(shell, f.wrapped);
  b.delete();
  return shell;
}

/** The edges only one of the faces has: their outline. */
function freeEdges(faces: Face[]): { e: Edge; f: Face }[] {
  const out: { e: Edge; f: Face }[] = [];
  for (const f of faces)
    for (const e of f.edges) {
      if (faces.some((g) => g !== f && g.edges.some((x) => x.wrapped.IsSame(e.wrapped)))) continue;
      if (f.edges.filter((x) => x.wrapped.IsSame(e.wrapped)).length > 1) continue; // (a seam: on both sides of one face)
      if (!out.some((r) => r.e.wrapped.IsSame(e.wrapped))) out.push({ e, f });
    }
  return out;
}

/**
 * The patch moved out by d (in, d < 0), square to itself: round the outside of an edge between two of its faces the
 * kernel goes round in a curve; in a corner between them, the two moved faces run on through one another - each cut
 * back to where it meets the other (the pieces nearer the patch than d, past that, left out).
 */
function moved(faces: Face[], d: number, patch: { wrapped: unknown }, D: number): Face[] {
  const oc = getOC();
  const off = new oc.BRepOffsetAPI_MakeOffsetShape();
  const progress = new oc.Message_ProgressRange();
  let made: Face[];
  let joined = true;
  try {
    off.PerformByJoin(shellOf(faces) as never, d, 1e-6, oc.BRepOffset_Mode.BRepOffset_Skin, false, false, oc.GeomAbs_JoinType.GeomAbs_Arc, false, progress);
    if (!off.IsDone()) throw new Error("offset");
    const s = cast(off.Shape()) as Shape3D;
    made = s.faces;
    joined = subShapes(s, "SHELL").length <= 1;
  } finally {
    off.delete();
    progress.delete();
  }
  // (Joined up as one, the kernel went round where it had to: nothing runs on past another.)
  if (made.length <= 1 || joined) return made;
  // Where two of them run on through one another (a corner between two of the faces, moved out of it; an edge between
  // them, moved in under it): each face moved on its own and cut by its neighbours' moved faces made larger - so the
  // line where they cross runs right across it, not to the very point where the two outlines meet, where the kernel
  // couldn't cut - and only its part as far from the patch as the distance kept.
  const t = Math.abs(d);
  const fuzz = Math.max(t * 1e-5, D * 1e-7);
  const kept: Face[] = [];
  faces.forEach((f, i) => {
    const mine = offsetOne(f, d);
    if (!mine) throw new Error("offset");
    const tools = faces
      .filter((g, j) => j !== i && g.edges.some((e) => f.edges.some((x) => x.wrapped.IsSame(e.wrapped))))
      .map((g) => offsetOne(larger(g), d))
      .filter((g): g is Face => !!g);
    const pieces = tools.length ? split(mine, tools, fuzz) : [mine];
    for (const piece of pieces) {
      const at = innerPoint(piece);
      if (!at || distTo(patch, at) > t * (1 - 1e-4) - D * 1e-7) kept.push(piece);
    }
  });
  return kept;
}

/** A face moved square to itself by d (out, along its way out). */
function offsetOne(f: Face, d: number): Face | null {
  const oc = getOC();
  const off = new oc.BRepOffsetAPI_MakeOffsetShape();
  try {
    off.PerformBySimple(f.wrapped, d);
    if (!off.IsDone()) return null;
    const got = cast(off.Shape()) as Shape3D;
    return got.faces[0] ?? null;
  } catch {
    return null;
  } finally {
    off.delete();
  }
}

/** The face's surface, half as far again each way round it (the face itself, where the surface ends there). */
function larger(f: Face): Face {
  const oc = getOC();
  const { uMin, uMax, vMin, vMax } = f.UVBounds;
  const surface = oc.BRep_Tool.Surface(f.wrapped);
  for (const k of [0.5, 0.2, 0.05]) {
    const du = (uMax - uMin) * k;
    const dv = (vMax - vMin) * k;
    try {
      const mk = new oc.BRepBuilderAPI_MakeFace(surface, uMin - du, uMax + du, vMin - dv, vMax + dv, 1e-6);
      try {
        if (!mk.IsDone()) continue;
        const made = mk.Face();
        // (Facing the way the face does: moved out, it goes the same way.)
        return cast(f.orientation === "backward" ? made.Reversed() : made) as Face;
      } finally {
        mk.delete();
      }
    } catch {
      // a smaller margin, or the face itself
    }
  }
  return f;
}

/** The face cut along where the tools cross it, in pieces. */
function split(f: Face, tools: Face[], fuzz: number): Face[] {
  const oc = getOC();
  const sp = new oc.BRepAlgoAPI_Splitter();
  const args = new oc.NCollection_List_TopoDS_Shape();
  const with_ = new oc.NCollection_List_TopoDS_Shape();
  const progress = new oc.Message_ProgressRange();
  try {
    args.Append(f.wrapped);
    for (const g of tools) with_.Append(g.wrapped);
    sp.SetArguments(args);
    sp.SetTools(with_);
    sp.SetFuzzyValue(fuzz);
    sp.Build(progress);
    if (!sp.IsDone()) return [f];
    const got = (cast(sp.Shape()) as Shape3D).faces;
    return got.length ? got : [f];
  } finally {
    sp.delete();
    args.delete();
    with_.delete();
    progress.delete();
  }
}

/** The faces sewn together where they meet (edges that overlap only in part cut to match); as they were, if not. */
function joinedUp(faces: Face[], tol: number): Face[] {
  if (faces.length < 2) return faces;
  const oc = getOC();
  const sew = new oc.BRepBuilderAPI_Sewing(tol, true, true, true, false);
  const progress = new oc.Message_ProgressRange();
  try {
    for (const f of faces) sew.Add(f.wrapped);
    sew.Perform(progress);
    const got = (cast(sew.SewedShape()) as Shape3D).faces;
    return got.length >= faces.length ? got : faces;
  } finally {
    sew.delete();
    progress.delete();
  }
}

/** A ruled face from the point to the edge: straight lines from it to each point of the edge. */
function cone(apex: Vec3, e: Edge): Face[] {
  const oc = getOC();
  const ts = new oc.BRepOffsetAPI_ThruSections(false, true, 1e-6);
  const progress = new oc.Message_ProgressRange();
  const v = makeVertex(apex);
  try {
    ts.AddVertex(v.wrapped);
    ts.AddWire(assembleWire([cast(e.wrapped.Oriented(oc.TopAbs_Orientation.TopAbs_FORWARD)) as Edge]).wrapped);
    ts.CheckCompatibility(false);
    ts.Build(progress);
    if (!ts.IsDone()) throw new Error("cone");
    return (cast(ts.Shape()) as Shape3D).faces;
  } finally {
    ts.delete();
    progress.delete();
  }
}

/** The edges end to end round one loop, each with its ends in the loop's order; null if they don't make one loop. */
function loopOf(edges: Edge[], tol: number): { e: Edge; a: Vec3; b: Vec3 }[] | null {
  if (!edges.length) return null;
  const left = [...edges];
  const first = left.shift()!;
  const out = [{ e: first, a: tup(first.startPoint), b: tup(first.endPoint) }];
  while (left.length) {
    const at = out[out.length - 1].b;
    const k = left.findIndex((x) => dist(tup(x.startPoint), at) < tol || dist(tup(x.endPoint), at) < tol);
    if (k < 0) return null;
    const x = left.splice(k, 1)[0];
    const forward = dist(tup(x.startPoint), at) < tol;
    out.push({ e: x, a: forward ? tup(x.startPoint) : tup(x.endPoint), b: forward ? tup(x.endPoint) : tup(x.startPoint) });
  }
  return dist(out[out.length - 1].b, out[0].a) < tol ? out : null;
}

/** The point of the edge nearest p. */
function foot(e: Edge, p: Vec3): Vec3 {
  const oc = getOC();
  const v = makeVertex(p);
  const ds = new oc.BRepExtrema_DistShapeShape(e.wrapped, v.wrapped);
  try {
    if (!ds.IsDone() || ds.NbSolution() < 1) return p;
    const q = ds.PointOnShape1(1);
    const out: Vec3 = [q.X(), q.Y(), q.Z()];
    q.delete();
    return out;
  } finally {
    ds.delete();
    v.delete();
  }
}

/** The edge cut in pieces at the points (on it). */
function cutAt(e: Edge, at: Vec3[]): Edge[] {
  const oc = getOC();
  const sp = new oc.BRepAlgoAPI_Splitter();
  const args = new oc.NCollection_List_TopoDS_Shape();
  const tools = new oc.NCollection_List_TopoDS_Shape();
  const progress = new oc.Message_ProgressRange();
  try {
    args.Append(e.wrapped);
    for (const p of at) tools.Append(makeVertex(p).wrapped);
    sp.SetArguments(args);
    sp.SetTools(tools);
    sp.Build(progress);
    if (!sp.IsDone()) return [e];
    const got = cast(sp.Shape());
    const edges = "edges" in got ? (got as unknown as { edges: Edge[] }).edges : [];
    return edges.length > 1 ? edges : [e];
  } finally {
    sp.delete();
    args.delete();
    tools.delete();
    progress.delete();
  }
}

/** A point well inside a face (its middle may not be: a trimmed face's surface runs on past it). */
function innerPoint(f: Face): Vec3 | null {
  for (let k = 3; k <= 9; k += 2)
    for (let i = 1; i < k; i++)
      for (let j = 1; j < k; j++) {
        const p = tup(f.pointOnSurface(i / k, j / k));
        if (distTo(f, p) < 1e-7) return p;
      }
  return null;
}

/** A freeform skin, ruled, from one edge to the other (the two taken the same way round). */
function wall(a: Edge, b: Edge): Face[] {
  const oc = getOC();
  // (Each taken from its start to its end as it lies - as an edge of its face it may run the other way, and the loft
  // goes the way the edge runs: half the skins came out crossed.)
  const FWD = oc.TopAbs_Orientation.TopAbs_FORWARD;
  const flip = dist(tup(a.startPoint), tup(b.startPoint)) + dist(tup(a.endPoint), tup(b.endPoint)) > dist(tup(a.startPoint), tup(b.endPoint)) + dist(tup(a.endPoint), tup(b.startPoint));
  const aw = cast(a.wrapped.Oriented(FWD)) as Edge;
  const bw = cast(flip ? b.wrapped.Oriented(FWD).Reversed() : b.wrapped.Oriented(FWD)) as Edge;
  const ts = new oc.BRepOffsetAPI_ThruSections(false, true, 1e-6);
  const progress = new oc.Message_ProgressRange();
  try {
    ts.AddWire(assembleWire([aw]).wrapped);
    ts.AddWire(assembleWire([bw]).wrapped);
    ts.CheckCompatibility(false);
    ts.Build(progress);
    if (!ts.IsDone()) throw new Error("wall");
    return (cast(ts.Shape()) as Shape3D).faces;
  } finally {
    ts.delete();
    progress.delete();
  }
}

/** The faces sewn into one closed shell, and that made a solid (outside out); null if they don't close. */
function sewn(faces: unknown[], tol: number): Shape3D | null {
  const oc = getOC();
  const sew = new oc.BRepBuilderAPI_Sewing(tol, true, true, true, false);
  const progress = new oc.Message_ProgressRange();
  const fix = new oc.ShapeFix_Solid();
  try {
    for (const f of faces) sew.Add(f as never);
    sew.Perform(progress);
    // (Anything left open: not closed - not a solid.)
    if (sew.NbFreeEdges() > 0) return null;
    const shells = subShapes(cast(sew.SewedShape()) as Shape3D, "SHELL");
    if (shells.length !== 1) return null;
    const made = fix.SolidFromShell(oc.TopoDS.Shell(shells[0]));
    oc.BRepLib.OrientClosedSolid(oc.TopoDS.Solid(made));
    let solid = cast(made) as Shape3D;
    if (quickVolume(solid) < 0) solid = cast(solid.wrapped.Reversed()) as Shape3D;
    return quickVolume(solid) > 0 ? solid : null;
  } finally {
    sew.delete();
    progress.delete();
    fix.delete();
  }
}

/**
 * Whether the new faces run into the body anywhere: points spread over them, away from their edges, all outside the
 * body (raised) or all inside it (sunk) - which side, by the way out of the body's face nearest each. Only the body's
 * faces about the new ones are asked: the rest are too far off to be met. (Asked of the whole solid, the kernel tried
 * each point against every face to know if it was inside - 0.4 s on a shoe of curved faces; cut with the body's faces
 * instead, it took seconds over where they meet along the outline.)
 */
function runsInto(made: Face[], far: Face[], body: Shape3D, out: boolean, tol: number): boolean {
  const oc = getOC();
  const boxes = made.map((f) => looseBox(f as unknown as Shape3D));
  const lo = [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b[0][k])));
  const hi = [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b[1][k])));
  // (Grown by as much again: the face nearest a point may lie a little outside the new faces' box.)
  const grow = Math.max(Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) * 0.5, tol);
  const near = body.faces.filter((f) => {
    const [a, b] = looseBox(f as unknown as Shape3D);
    return [0, 1, 2].every((k) => a[k] <= hi[k] + grow && b[k] >= lo[k] - grow);
  });
  if (!near.length) return false;
  const skin = makeCompound(near.map((f) => f.clone()));
  const ds = new oc.BRepExtrema_DistShapeShape();
  const gp = new oc.BRepGProp_Face(false);
  const pnt = new oc.gp_Pnt();
  const vec = new oc.gp_Vec();
  const progress = new oc.Message_ProgressRange();
  // (Nearest an edge or a corner of the body - round an edge the copy curves over - which side is not plain from one
  // face: the whole solid asked for those few.)
  let whole: InstanceType<typeof oc.BRepExtrema_DistShapeShape> | null = null;
  try {
    ds.LoadS1(skin.wrapped);
    // The moved copy: four points on each of its faces. (Not the skins between: they stand on the drawn outline, the
    // body's nearest place to any of their points an edge of it - which says nothing about which side they are on.
    // Where they would run into the body, the copy does too.)
    const spots = far.flatMap((f) => [[1 / 3, 1 / 3], [2 / 3, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 2 / 3]].map(([u, v]) => tup(f.pointOnSurface(u, v))).filter((p) => distTo(f, p) <= tol));
    for (const p of spots) {
      const v = makeVertex(p);
      try {
        ds.LoadS2(v.wrapped);
        if (!ds.Perform(progress) || ds.NbSolution() < 1) continue;
        // On the body's skin: it meets the body there.
        if (ds.Value() < tol) return true;
        const sup = ds.SupportOnShape1(1);
        if (sup.ShapeType() !== oc.TopAbs_ShapeEnum.TopAbs_FACE) {
          if (!whole) {
            whole = new oc.BRepExtrema_DistShapeShape();
            whole.LoadS1(body.wrapped);
          }
          whole.LoadS2(v.wrapped);
          if (!whole.Perform(progress)) return true;
          const inside = whole.InnerSolution();
          if (out ? inside : !inside) return true;
          continue;
        }
        const { u, v: w } = ds.ParOnFaceS1(1, 0, 0);
        gp.Load(oc.TopoDS.Face(sup));
        gp.Normal(u, w, pnt, vec);
        const q = ds.PointOnShape1(1);
        const side = (p[0] - q.X()) * vec.X() + (p[1] - q.Y()) * vec.Y() + (p[2] - q.Z()) * vec.Z();
        q.delete();
        const inside = side < 0;
        if (out ? inside : !inside) return true;
      } finally {
        v.delete();
      }
    }
    return false;
  } finally {
    ds.delete();
    whole?.delete();
    gp.delete();
    pnt.delete();
    vec.delete();
    progress.delete();
  }
}

/** Raise the faces out of the body by d (> 0), or sink them into it (d < 0). */
export function raiseFaces(body: Shape3D, faces: Face[], d: number): Shape3D {
  const t = Math.abs(d);
  if (!(t > 1e-9)) throw new Error("Distance is zero");
  if (!faces.length) throw new Error("Pick the faces to raise");
  const D = sizeOf(body);
  const out = d > 0;
  const tol = Math.max(D * 1e-6, 1e-7);
  const rim = freeEdges(faces);
  if (!rim.length) throw new Error("These faces have no outline (they close round on themselves)");
  // An outline on the body's own sharp edge, where the skin would lie on the face beyond (sunk at an outer edge,
  // raised in a corner): pushing a whole face is Move Face's.
  for (const { e, f } of rim) {
    const beyond = body.faces.find((g) => !g.wrapped.IsSame(f.wrapped) && g.edges.some((x) => x.wrapped.IsSame(e.wrapped)));
    if (!beyond) continue;
    const m = tup(e.pointAt(0.5));
    if (dot(norm(tup(f.normalAt(m))), norm(tup(beyond.normalAt(m)))) > Math.cos((5 * Math.PI) / 180)) continue;
    if (outward(e, f, beyond) !== out)
      throw new Error(out ? "Raising faces up to the inside of a corner is Move Face's work (pulled out, the sides follow) - Raise is for patches inside a face, like a 3D Sketch's" : "Sinking faces up to the body's edge is Move Face's work (pushed in, the sides follow) - Sink is for patches inside a face, like a 3D Sketch's");
  }
  const patch = makeCompound(faces.map((f) => f.clone()));
  // (Cut back to one another, its pieces sewn into one: the lines where they were cut, a hair apart at their ends, made
  // one - what is left over of either closed at the edge below, below.)
  const join = Math.max(t * 1e-4, tol * 10);
  const sharp = joinedUp(moved(faces, d, patch, D), join);
  if (!sharp.length) throw new Error(out ? "These faces can't be moved out that far - try a smaller distance" : "These faces can't be moved in that far - try a smaller distance");
  // The skins, the corners and all, put to the moved faces and onto the body.
  const assemble = (far: Face[], strict = false): Shape3D => {
    if (!far.length) throw new Error(out ? "These faces can't be moved out that far - try a smaller distance" : "These faces can't be moved in that far - try a smaller distance");
    // The drawn outline and the moved copy's, each in order round the patch.
    const close = Math.max(t * 1e-3, tol * 10);
    const rimLoop = loopOf(rim.map((r) => r.e), close);
    const farLoop = loopOf(freeEdges(far).map((r) => r.e), close);
    if (!rimLoop || !farLoop) throw new Error("Raise / Sink takes a patch with one outline - one without holes in it (a ring: raise its pieces one at a time)");
    const faceOf = (e: Edge) => rim.find((r) => r.e === e)!.f;
    const walls: Face[] = [];
    const used = new Set<Edge>();
    // Round the drawn outline: each drawn edge's copy, the skin between them square to the faces - from the part of the
    // drawn edge the copy is moved from (all of it, unless the copy was cut back at an end: where the moved faces met,
    // or a round between them). What is left between one skin and the next - drawn pieces whose copies were cut away
    // (a whole piece, short, near a corner), and pieces of the copy's outline that are no drawn edge's copy (round an
    // edge of the body, or a corner's round) - is closed after.
    type Wall = { rimA: Vec3; rimB: Vec3; farA: Vec3; farB: Vec3; copy: Edge };
    type Bit = { wall: Wall } | { e: Edge; a: Vec3; b: Vec3; f: Face };
    const seq: Bit[] = [];
    for (const { e, a, b } of rimLoop) {
      const f = faceOf(e);
      // Its copy: the edge of the moved patch through a point of it moved square out (in) by the distance.
      let copy: Edge | undefined;
      for (const s of [0.5, 0.3, 0.7, 0.1, 0.9]) {
        const p = tup(e.pointAt(s));
        const q = add(p, scale(norm(tup(f.normalAt(p))), d));
        copy = farLoop.find((g) => !used.has(g.e) && distTo(g.e, q) < close)?.e;
        if (copy) break;
      }
      if (!copy) {
        seq.push({ e, a, b, f });
        continue;
      }
      used.add(copy);
      const cs = [tup(copy.startPoint), tup(copy.endPoint)];
      const feet = cs.map((c) => foot(e, c));
      const cuts = feet.filter((q) => dist(q, a) > close && dist(q, b) > close);
      const parts = cuts.length ? cutAt(e, cuts) : [e];
      const ends = (x: Edge) => [tup(x.startPoint), tup(x.endPoint)];
      const mid = parts.find((x) => feet.every((q) => ends(x).some((r) => dist(q, r) < close))) ?? e;
      walls.push(...wall(mid, copy));
      // (Its ends in the outline's order: the one nearer where the drawn edge begins first.)
      const k = dist(feet[0], a) <= dist(feet[1], a) ? 0 : 1;
      const w: Wall = { rimA: feet[k], rimB: feet[1 - k], farA: cs[k], farB: cs[1 - k], copy };
      const partFrom = (p: Vec3, q: Vec3) => parts.find((x) => x !== mid && ends(x).some((r) => dist(r, p) < close) && ends(x).some((r) => dist(r, q) < close));
      if (dist(a, w.rimA) > close) {
        const x = partFrom(a, w.rimA);
        if (!x) throw new Error("cut");
        seq.push({ e: x, a, b: w.rimA, f });
      }
      seq.push({ wall: w });
      if (dist(w.rimB, b) > close) {
        const x = partFrom(w.rimB, b);
        if (!x) throw new Error("cut");
        seq.push({ e: x, a: w.rimB, b, f });
      }
    }
    const wallsAt = seq.flatMap((x, i) => ("wall" in x ? [i] : []));
    if (!wallsAt.length) throw new Error(out ? "Raised that far, the faces pass over their own outline - try a smaller distance" : "Sunk that far, the faces pass under their own outline - try a smaller distance");
    // The copy's outline goes round the same way as the drawn one, or the other: which way, by where the copies are.
    const n = farLoop.length;
    const at = (x: Edge) => farLoop.findIndex((g) => g.e === x);
    const wallOf = (i: number) => (seq[i] as { wall: Wall }).wall;
    let ahead = 0;
    for (let k = 0; k < wallsAt.length; k++) {
      const i0 = at(wallOf(wallsAt[k]).copy);
      const i1 = at(wallOf(wallsAt[(k + 1) % wallsAt.length]).copy);
      if (i0 !== i1) ahead += (i1 - i0 + n) % n <= n / 2 ? 1 : -1;
    }
    const step = ahead >= 0 ? 1 : n - 1;
    // Between one skin and the next: closed with ruled faces, each straight from a point to a curve - the drawn pieces
    // there from the copy's end above them, and the copy's pieces from a point of the drawn ones (where they go from one
    // face of the body to the next, if they do). (One face over the lot, twisted from one face of the body to the
    // other, bulged out past the body's corner; a fan of filled faces took the kernel seconds to check.)
    for (let k = 0; k < wallsAt.length; k++) {
      const i = wallsAt[k];
      const j = wallsAt[(k + 1) % wallsAt.length];
      const w0 = wallOf(i);
      const w1 = wallOf(j);
      const drawn: { e: Edge; a: Vec3; b: Vec3; f: Face }[] = [];
      for (let q = (i + 1) % seq.length; q !== j; q = (q + 1) % seq.length) drawn.push(seq[q] as { e: Edge; a: Vec3; b: Vec3; f: Face });
      const copyBits: Edge[] = [];
      if (wallsAt.length > 1 || at(w0.copy) !== at(w1.copy)) {
        for (let q = (at(w0.copy) + step) % n; q !== at(w1.copy); q = (q + step) % n) {
          if (used.has(farLoop[q].e)) throw new Error("order");
          copyBits.push(farLoop[q].e);
        }
      } else for (let q = (at(w0.copy) + step) % n; q !== at(w0.copy); q = (q + step) % n) copyBits.push(farLoop[q].e);
      if (!drawn.length && !copyBits.length) continue;
      // The point the copy's pieces are closed from: where the drawn ones go onto another face, else where they begin.
      let split = drawn.findIndex((x, q) => q > 0 && !x.f.wrapped.IsSame(drawn[q - 1].f.wrapped));
      if (split < 0) split = 0;
      const v = drawn.length ? (split === 0 ? drawn[0].a : drawn[split].a) : w0.rimB;
      drawn.forEach((x, q) => walls.push(...cone(q < split ? w0.farB : w1.farA, x.e)));
      for (const g of copyBits) walls.push(...cone(v, g));
    }
    const others = body.faces.filter((g) => !faces.some((f) => f.wrapped.IsSame(g.wrapped)));
    const made = [...walls, ...far];
    // (A rounded try: none of what it makes a sliver - two of its pieces all but meeting near a crossing left one, hair
    // thin, on a plate's edge among many holes. The sharp one is the last way, as it comes.)
    if (strict) {
      const areas = made.map((f) => measureArea(f));
      const total = areas.reduce((a, b) => a + b, 0);
      if (areas.some((a) => a < total * 1e-4)) throw new Error("sliver");
    }
    const sewTol = Math.max(t * 1e-4, tol * 10);
    // Sewn on along the drawn outline - unless it would run into the body elsewhere.
    if (!runsInto(made, far, body, out, Math.max(t * 1e-3, tol * 100))) {
      const whole = sewn([...others.map((f) => f.wrapped), ...made.map((f) => f.wrapped)], sewTol);
      if (whole) return whole;
    }
    // Put on (taken off) as a piece: the patch, its copy and the skin between, closed.
    const piece = sewn([...faces.map((f) => f.wrapped), ...made.map((f) => f.wrapped)], sewTol);
    if (!piece) throw new Error(out ? "The raised faces don't close up into a piece - try a smaller distance" : "The sunk faces don't close up into a piece - try a smaller distance");
    const result = (out ? body.fuse(piece) : body.cut(piece)) as Shape3D;
    const solids = subShapes(result, "SOLID");
    if (solids.length !== 1) throw new Error(out ? "Raised, it would come apart from the body" : "Sunk that far, it would cut the body in two - try a smaller distance");
    return cast(solids[0]) as Shape3D;
  };
  // Where two of the moved faces were cut back to one another (raised into a corner, sunk under an outer edge) they
  // meet in a crease. Rounded as the kernel rounds them the other way round (sunk into a corner, raised over an edge:
  // the moved faces part there, and a round closes the gap): moved further by a radius, cut back sharp, and moved back
  // by it - going back, the faces at the crease part, and the kernel rounds it (round the corner where three meet, a
  // ball). The radius the distance; where the outline's pieces near the corner are too short for that (cut back so far
  // that one has nothing left to put a skin to), half, a quarter - and sharp as the last way. (Rounded with a fillet
  // afterwards, the kernel failed where the creases end against the skins.)
  if (creaseCount(sharp)) {
    const way = Math.sign(d);
    for (const k of [1, 0.5, 0.25]) {
      const r = t * k;
      let back: Face[] | null = null;
      try {
        back = offsetFaces(joinedUp(moved(faces, d + way * r, patch, D), join), -way * r);
      } catch {
        back = null;
      }
      if (!back || creaseCount(back)) continue;
      try {
        // (Made, and checked: rounded, a pocket under a plate's edge among many holes came out broken - not an error.)
        const got = assemble(back, true);
        if (validNow(got.wrapped)) return got;
      } catch {
        // a smaller round
      }
    }
  }
  return assemble(sharp);
}

/** How many edges two of the faces share at an angle (not one rounding into the next). */
function creaseCount(far: Face[]): number {
  let n = 0;
  far.forEach((fa, i) => {
    for (const e of fa.edges) {
      const fb = far.find((g, j) => j > i && g.edges.some((x) => x.wrapped.IsSame(e.wrapped)));
      if (!fb) continue;
      const m = tup(e.pointAt(0.5));
      if (dot(norm(tup(fa.normalAt(m))), norm(tup(fb.normalAt(m)))) < Math.cos((5 * Math.PI) / 180)) n++;
    }
  });
  return n;
}

/** The faces (joined as one) moved by d square to themselves, the kernel rounding where they part; null if it can't. */
function offsetFaces(faces: Face[], d: number): Face[] | null {
  const oc = getOC();
  const off = new oc.BRepOffsetAPI_MakeOffsetShape();
  const progress = new oc.Message_ProgressRange();
  try {
    off.PerformByJoin(shellOf(faces) as never, d, 1e-6, oc.BRepOffset_Mode.BRepOffset_Skin, false, false, oc.GeomAbs_JoinType.GeomAbs_Arc, false, progress);
    if (!off.IsDone()) return null;
    const s = cast(off.Shape()) as Shape3D;
    return subShapes(s, "SHELL").length === 1 ? s.faces : null;
  } catch {
    return null;
  } finally {
    off.delete();
    progress.delete();
  }
}
