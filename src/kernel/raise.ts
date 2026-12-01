// Raise and sink: faces picked on a body - one or many, flat or curved, over its edges (a patch Body draw cut out of
// its faces) - moved out from it by a distance, square to them everywhere, the body grown to them; or moved in, the
// body cut back. What it makes is one piece, whatever faces it goes over.
//
// Each face thickened on its own (its walls square to it), a wedge along each sharp edge two of them share (to close
// the gap their slabs leave over it), all of that trimmed to the body grown by the distance (the kernel's offset: it
// carries on round curves and over edges, rounded or sharp) - and put on. Sunk: the same inwards, and taken off.

import { assembleWire, basicFaceExtrusion, cast, getOC, makeFace, makeLine, makeVertex, Vector, type Edge, type Face, type Shape3D } from "replicad";
import type { Vec3 } from "../doc/types";
import { add, dot, norm, scale, sub } from "../geom";
import { subShapes } from "./health";
import { unify } from "./faceEdit";
import { quickVolume } from "./ocFree";

const tup = (v: { toTuple(): number[] }) => v.toTuple() as Vec3;

function sizeOf(s: Shape3D): number {
  const bb = s.boundingBox;
  return Math.hypot(bb.width, bb.height, bb.depth) || 1;
}

/** The body grown by `by` all round (brought in, `by` < 0); null if the kernel can't. */
function grown(body: Shape3D, by: number): Shape3D | null {
  const oc = getOC();
  const src = unify(body);
  for (const join of [oc.GeomAbs_JoinType.GeomAbs_Intersection, oc.GeomAbs_JoinType.GeomAbs_Arc]) {
    const off = new oc.BRepOffsetAPI_MakeOffsetShape();
    const progress = new oc.Message_ProgressRange();
    try {
      off.PerformByJoin(src.wrapped, by, 1e-6, oc.BRepOffset_Mode.BRepOffset_Skin, true, false, join, false, progress);
      if (!off.IsDone()) continue;
      let got = cast(off.Shape()) as Shape3D;
      if (got.wrapped.ShapeType() === oc.TopAbs_ShapeEnum.TopAbs_SHELL) {
        const fix = new oc.ShapeFix_Solid();
        try {
          got = cast(fix.SolidFromShell(oc.TopoDS.Shell(got.wrapped))) as Shape3D;
        } finally {
          fix.delete();
        }
      }
      const solids = subShapes(got, "SOLID");
      if (solids.length === 1) {
        const s = cast(solids[0]) as Shape3D;
        return quickVolume(s) < 0 ? (cast(s.wrapped.Reversed()) as Shape3D) : s;
      }
    } catch {
      // the other way of joining, below
    } finally {
      off.delete();
      progress.delete();
    }
  }
  return null;
}

type Sample = { p: Vec3; n: Vec3 };

/** A point in the face (near its middle) and the way out of it there. */
function inFace(f: Face): Sample | null {
  const oc = getOC();
  const g = new oc.GProp_GProps();
  try {
    oc.BRepGProp.SurfaceProperties(f.wrapped, g, false, false);
    const c = g.CentreOfMass();
    const v = makeVertex([c.X(), c.Y(), c.Z()]);
    c.delete();
    const ds = new oc.BRepExtrema_DistShapeShape(f.wrapped, v.wrapped);
    try {
      if (!ds.IsDone() || ds.NbSolution() < 1) return null;
      const q = ds.PointOnShape1(1);
      const p: Vec3 = [q.X(), q.Y(), q.Z()];
      q.delete();
      return { p, n: norm(tup(f.normalAt(p))) };
    } finally {
      ds.delete();
      v.delete();
    }
  } finally {
    g.delete();
  }
}

/** Whether a point is inside a solid. */
function inside(solid: Shape3D, p: Vec3): boolean {
  const oc = getOC();
  const v = makeVertex(p);
  const ds = new oc.BRepExtrema_DistShapeShape();
  try {
    ds.LoadS1(solid.wrapped);
    ds.LoadS2(v.wrapped);
    ds.Perform(new oc.Message_ProgressRange());
    return ds.IsDone() && ds.InnerSolution();
  } finally {
    ds.delete();
    v.delete();
  }
}

/**
 * The face thickened by L, out of the body (`out`) or into it: a slab over it, its walls square to it - from a hair
 * (`eps`) on the other side of the face, so that it overlaps the body there rather than lying on its face (lying on
 * it, putting it on or taking it off took the kernel seconds). Which way the kernel offsets and thickens is not told:
 * the one that has the face's middle half way along in it, and a point just behind the face too.
 */
function slab(f: Face, L: number, out: boolean, eps: number): Shape3D | null {
  const oc = getOC();
  const mid = inFace(f);
  if (!mid) return null;
  const s = out ? 1 : -1;
  const probe = add(mid.p, scale(mid.n, s * L * 0.5));
  const behind = add(mid.p, scale(mid.n, -s * eps * 0.5));
  for (const e of [eps, -eps]) {
    let start: unknown = f.wrapped;
    const off = new oc.BRepOffsetAPI_MakeOffsetShape();
    try {
      off.PerformBySimple(f.wrapped, e);
      if (!off.IsDone()) continue;
      start = off.Shape();
      for (const k of [L + eps, -(L + eps)]) {
        const th = new oc.BRepOffsetAPI_MakeThickSolid();
        try {
          th.MakeThickSolidBySimple(start as never, k);
          if (!th.IsDone()) continue;
          let sl = cast(th.Shape()) as Shape3D;
          if (quickVolume(sl) < 0) sl = cast(sl.wrapped.Reversed()) as Shape3D;
          if (inside(sl, probe) && inside(sl, behind)) return sl;
        } catch {
          // the other way, or none
        } finally {
          th.delete();
        }
      }
    } catch {
      // the other way
    } finally {
      off.delete();
    }
  }
  return null;
}

/**
 * Along an edge two of the faces share where they meet at an angle: the wedge their two slabs leave open over it (or
 * overlap in - harmless), from a hair inside to L out along each face's way out (in, `out` false).
 */
function wedge(e: Edge, fa: Face, fb: Face, L: number, out: boolean, step: number): Shape3D | null {
  const oc = getOC();
  const s = out ? 1 : -1;
  const k = e.geomType === "LINE" ? 1 : Math.max(2, Math.min(24, Math.ceil(e.length / step)));
  const wires = [];
  for (let i = 0; i <= k; i++) {
    const p = tup(e.pointAt(i / k));
    const na = norm(tup(fa.normalAt(p)));
    const nb = norm(tup(fb.normalAt(p)));
    // Faces turned the same way, or folded right back over: nothing between them to fill.
    if (dot(na, nb) > Math.cos((3 * Math.PI) / 180) || dot(na, nb) < -0.98) return null;
    const both = norm(add(na, nb));
    const quad: Vec3[] = [add(p, scale(both, -s * L * 0.05)), add(p, scale(na, s * L)), add(p, scale(both, s * L * 1.5)), add(p, scale(nb, s * L))];
    wires.push(assembleWire(quad.map((q, j) => makeLine(q, quad[(j + 1) % 4]))));
  }
  // Along a straight edge: the first section swept along it. (Made as a loft, its skin faced inwards, and put on the
  // body it took away instead.)
  if (k === 1) {
    try {
      return basicFaceExtrusion(makeFace(wires[0]), new Vector(sub(tup(e.endPoint), tup(e.startPoint)))) as Shape3D;
    } catch {
      return null;
    }
  }
  const ts = new oc.BRepOffsetAPI_ThruSections(true, true, 1e-6);
  const progress = new oc.Message_ProgressRange();
  try {
    for (const w of wires) ts.AddWire(w.wrapped);
    ts.CheckCompatibility(false);
    ts.Build(progress);
    if (!ts.IsDone()) return null;
    const shells = subShapes(cast(ts.Shape()) as Shape3D, "SHELL");
    if (shells.length !== 1) return null;
    const fix = new oc.ShapeFix_Solid();
    try {
      const made = cast(fix.SolidFromShell(oc.TopoDS.Shell(shells[0]))) as Shape3D;
      return quickVolume(made) > 0 ? made : null;
    } finally {
      fix.delete();
    }
  } catch {
    return null;
  } finally {
    ts.delete();
    progress.delete();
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
  const oc = getOC();
  const off = (q: Vec3) => {
    const v = makeVertex(q);
    const ds = new oc.BRepExtrema_DistShapeShape(fa.wrapped, v.wrapped);
    try {
      return ds.IsDone() ? ds.Value() : Infinity;
    } finally {
      ds.delete();
      v.delete();
    }
  };
  const step = e.length * 0.02 + 1e-6;
  if (off(add(p, scale(into, step))) > off(add(p, scale(into, -step)))) into = scale(into, -1);
  return dot(into, nb) < 0;
}

/**
 * Two flat faces meeting at a straight edge, whose slabs overlap there (sunk round the outside of the edge, raised in
 * a corner): the room near the edge on each one's side of the plane half way between them, to take off the other's
 * slab - they then meet on that plane instead of overlapping. (Overlapping, their sides all but lay on one another
 * where the outline crosses the edge, and joining them took the kernel half a minute.)
 */
function sides(e: Edge, fa: Face, fb: Face, L: number): [Shape3D, Shape3D] | null {
  if (e.geomType !== "LINE" || fa.geomType !== "PLANE" || fb.geomType !== "PLANE") return null;
  const p0 = tup(e.startPoint);
  const p1 = tup(e.endPoint);
  const u = norm(sub(p1, p0));
  const mid = tup(e.pointAt(0.5));
  const na = norm(tup(fa.normalAt(mid)));
  const nb = norm(tup(fb.normalAt(mid)));
  const k = norm(sub(na, nb));
  if (!Number.isFinite(k[0])) return null;
  const w = norm([u[1] * k[2] - u[2] * k[1], u[2] * k[0] - u[0] * k[2], u[0] * k[1] - u[1] * k[0]] as Vec3);
  const r = 3 * L;
  const a0 = add(p0, scale(u, -r));
  const a1 = add(p1, scale(u, r));
  const quad: Vec3[] = [add(a0, scale(w, -r)), add(a1, scale(w, -r)), add(a1, scale(w, r)), add(a0, scale(w, r))];
  const face = () => makeFace(assembleWire(quad.map((q, j) => makeLine(q, quad[(j + 1) % 4]))));
  try {
    // (k points to a's side of the plane.)
    const aSide = basicFaceExtrusion(face(), new Vector(scale(k, r))) as Shape3D;
    const bSide = basicFaceExtrusion(face(), new Vector(scale(k, -r))) as Shape3D;
    return [aSide, bSide];
  } catch {
    return null;
  }
}

/** Raise the faces out of the body by d (> 0), or sink them into it (d < 0). */
export function raiseFaces(body: Shape3D, faces: Face[], d: number): Shape3D {
  const t = Math.abs(d);
  if (!(t > 1e-9)) throw new Error("Distance is zero");
  if (!faces.length) throw new Error("Pick the faces to raise");
  const D = sizeOf(body);
  const out = d > 0;
  // An outline on the body's own sharp edge, where the slab would bite into the face beyond (sunk at an outer edge,
  // raised in a corner): the face beyond would lose a strip along it. Pushing a whole face is Move Face's.
  for (const f of faces)
    for (const e of f.edges) {
      if (faces.some((g) => g !== f && g.edges.some((x) => x.wrapped.IsSame(e.wrapped)))) continue;
      const beyond = body.faces.find((g) => !g.wrapped.IsSame(f.wrapped) && g.edges.some((x) => x.wrapped.IsSame(e.wrapped)));
      if (!beyond) continue;
      const m = tup(e.pointAt(0.5));
      if (dot(norm(tup(f.normalAt(m))), norm(tup(beyond.normalAt(m)))) > Math.cos((5 * Math.PI) / 180)) continue;
      if (outward(e, f, beyond) !== out)
        throw new Error(out ? "Raising faces up to the inside of a corner is Move Face's work (pulled out, the sides follow) - Raise is for patches inside a face, like Body draw's" : "Sinking faces up to the body's edge is Move Face's work (pushed in, the sides follow) - Sink is for patches inside a face, like Body draw's");
    }
  const skin = grown(body, out ? t : -t);
  if (!skin) throw new Error(out ? "The body can't be grown that far round these faces - try a smaller distance" : "The body can't be brought in that far under these faces - try a smaller distance");
  // Past the grown body's far side (round a sharp edge it reaches √2 as far): trimmed to it after.
  const L = t * 1.8;
  const step = Math.min(Math.max(t / 3, D / 2000), D / 100);
  const parts: Shape3D[] = [];
  for (const f of faces) {
    const s = slab(f, L, out, Math.max(t * 0.02, D * 1e-5));
    if (!s) throw new Error("A face picked can't be thickened that far (it bends too tightly) - try a smaller distance");
    parts.push(s);
  }
  // The edges two of the faces share.
  const seen: Edge[] = [];
  faces.forEach((fa, i) => {
    for (const e of fa.edges) {
      if (seen.some((x) => x.wrapped.IsSame(e.wrapped))) continue;
      const fb = faces.find((g, j) => j !== i && g.edges.some((x) => x.wrapped.IsSame(e.wrapped)));
      if (!fb) continue;
      seen.push(e);
      // A gap between their slabs only round the outside of an edge (raised), or in a corner (sunk): elsewhere the
      // slabs overlap, and a wedge's square ends only left slivers where they met the slabs' sides - each slab is
      // kept to its own side of the edge there instead.
      if (outward(e, fa, fb) !== out) {
        const sd = sides(e, fa, fb, L);
        const ia = faces.indexOf(fa);
        const ib = faces.indexOf(fb);
        if (sd && ia >= 0 && ib >= 0) {
          parts[ia] = parts[ia].cut(sd[1]) as Shape3D;
          parts[ib] = parts[ib].cut(sd[0]) as Shape3D;
        }
        continue;
      }
      const w = wedge(e, fa, fb, L, out, step);
      if (w) parts.push(w);
    }
  });
  // Each trimmed to the grown body (out), or to what lies between the body and the body brought in (in), and put on
  // (taken off) one after another - the wedges first: each overlaps the body as changed so far, never only touches it.
  // (Joined to one another first, two slabs that only touch along the edge between them took the kernel seconds.)
  const order = [...parts.slice(faces.length), ...parts.slice(0, faces.length)];
  let result = body;
  if (out)
    for (const p of order) {
      result = result.fuse(p.intersect(skin) as Shape3D) as Shape3D;
    }
  else {
    // Sunk: the pieces joined first and taken off at once. (Taken off one after another, the second cut met the first
    // one's faces where they met, and took the kernel forty seconds.)
    let under = order[0].cut(skin) as Shape3D;
    for (const p of order.slice(1)) under = under.fuse(p.cut(skin) as Shape3D) as Shape3D;
    result = result.cut(under) as Shape3D;
  }
  const solids = subShapes(result, "SOLID");
  if (solids.length !== 1) throw new Error(out ? "Raised, it would come apart from the body" : "Sunk that far, it would cut the body in two - try a smaller distance");
  return cast(solids[0]) as Shape3D;
}
