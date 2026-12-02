// A round face's seam taken out of the way of a round or a bevel.
//
// A cylinder, a cone or a ball is one face that meets itself along a line: its seam. The kernel's rounds and bevels
// fail on an edge that ends on that line - they throw, or hand back a body with half of it gone - at any size,
// where the same edge on the same shape with the seam a little further round takes them at once. (A boss standing
// half over a plate's side, its seam at the plate's side: the upright edge where it meets the side could not be
// rounded 0.5, nor its foot on the plate, nor the plate's top edge beside it bevelled; the same edges on the boss's
// other side could. A shaft's flat ending at the seam: the same.) Where the seam lies is no part of the shape - it
// is only where the face's own measuring starts - and nothing in the kernel moves it.
//
// So, for the edges about to be rounded: the body is cut in two through the round face's axis, well away from every
// corner of that face, and put together again with the face left in its two halves. Neither half goes all the way
// round, so neither has a seam: the line where the seam was is plain face. Every other face cut on the way is made
// whole again. The same shape, to the kernel's own measure; taken only if it comes out sound and the same volume.
import { basicFaceExtrusion, cast, getOC, makePolygon, makeSolid, makeVertex, measureVolume, Vector, type Edge, type Face, type Shape3D } from "replicad";
import { openEdges, shapeValid, subShapes } from "./health";
import { sizeOf } from "./faceEdit";
import type { Vec3 } from "../doc/types";

type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const P = (v: { toTuple(): number[] }) => v.toTuple() as Vec3;
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);

const ROUND = new Set(["CYLINDRE", "CONE", "SPHERE"]);

/** The edges of `now` that lie along one of `olds` (edges of a body it was made from): those edges, or what is left of them. */
export function edgesAlong(now: Shape3D, olds: Edge[], tol: number): Edge[] {
  const oc = getOC() as Any;
  return now.edges.filter((e) => {
    if (e.length <= tol * 100) return false;
    const pts = [0, 0.25, 0.5, 0.75, 1].map((k) => P(e.pointAt(k)));
    return olds.some((m) => pts.every((p) => away(oc, p, m) <= tol));
  });
}

/** How far a point is from an edge. */
function away(oc: Any, p: Vec3, e: Edge): number {
  const v = makeVertex(p);
  const d = new oc.BRepExtrema_DistShapeShape(v.wrapped, e.wrapped);
  try {
    return d.IsDone() ? d.Value() : Infinity;
  } finally {
    d.delete();
  }
}

type Cut = { origin: Vec3; normal: Vec3; x: Vec3; seams: Edge[] };

/** The plane through a round face's axis to cut by, clear of the face's corners - if one of `ends` is on its seam. */
function cutFor(oc: Any, body: Shape3D, fi: number, edgesOf: Edge[][], ends: Vec3[], tol: number): Cut | null {
  const f = body.faces[fi];
  const all = edgesOf[fi];
  // (On no other face: a piece of the seam left as the face's plain border - a boss half off a plate - is still
  // "closed on the face" to the kernel, and is no seam.)
  const seams = all.filter((e) => oc.BRep_Tool.IsClosed(e.wrapped, f.wrapped) && !edgesOf.some((es, i) => i !== fi && es.some((x) => x.isSame(e))));
  if (!seams.length) return null;
  // (Such a left-over piece counts as the seam does for where the edges end: a bevel that ends at its far end fails the same way.)
  const marked = all.filter((e) => oc.BRep_Tool.IsClosed(e.wrapped, f.wrapped));
  if (!ends.some((p) => marked.some((s) => away(oc, p, s) <= tol * 10))) return null;
  const ad = new oc.BRepAdaptor_Surface(f.wrapped, true);
  const g = f.geomType === "CYLINDRE" ? ad.Cylinder() : f.geomType === "CONE" ? ad.Cone() : ad.Sphere();
  const pos = g.Position();
  const [loc, xd, yd] = [pos.Location(), pos.XDirection(), pos.YDirection()];
  try {
    const origin: Vec3 = [loc.X(), loc.Y(), loc.Z()];
    const x: Vec3 = [xd.X(), xd.Y(), xd.Z()];
    const y: Vec3 = [yd.X(), yd.Y(), yd.Z()];
    // Where round the axis the face's corners are, as the cut sees them: it passes both sides, so half a turn on is the same place.
    const at = all
      .filter((e) => !seams.includes(e))
      .flatMap((e) => [P(e.startPoint), P(e.endPoint)])
      .map((p) => sub(p, origin))
      .filter((v) => Math.hypot(dot(v, x), dot(v, y)) > tol)
      .map((v) => (Math.atan2(dot(v, y), dot(v, x)) + 2 * Math.PI) % Math.PI);
    // (The seam's own place too: the cut is not to run along it.)
    at.push(0);
    at.sort((a, b) => a - b);
    let best = { gap: -1, mid: Math.PI / 2 };
    for (let i = 0; i < at.length; i++) {
      const [a, b] = [at[i], i + 1 < at.length ? at[i + 1] : at[0] + Math.PI];
      if (b - a > best.gap) best = { gap: b - a, mid: (a + b) / 2 };
    }
    if (best.gap < 0.02) return null;
    const d = add(mul(x, Math.cos(best.mid)), mul(y, Math.sin(best.mid)));
    const axis = cross(x, y);
    return { origin, normal: cross(axis, d), x: d, seams };
  } finally {
    for (const o of [loc, xd, yd, pos, g, ad]) o.delete?.();
  }
}

/** The body cut by the plane and put together again, the round faces left in halves along it. Null if it does not come out the same. */
/** The edges in closed rings, each in order (by the ends they share). Null if they do not close up. */
function rings(edges: Edge[], tol: number): Edge[][] | null {
  const near = (a: Vec3, b: Vec3) => len(sub(a, b)) <= tol;
  const left = [...edges];
  const out: Edge[][] = [];
  while (left.length) {
    const first = left.shift()!;
    const ring = [first];
    const from = P(first.startPoint);
    let end = P(first.endPoint);
    while (!near(end, from)) {
      const k = left.findIndex((e) => near(P(e.startPoint), end) || near(P(e.endPoint), end));
      if (k < 0) return null;
      const e = left.splice(k, 1)[0];
      end = near(P(e.startPoint), end) ? P(e.endPoint) : P(e.startPoint);
      ring.push(e);
    }
    out.push(ring);
  }
  return out;
}

/**
 * Two pieces of one round face, side by side along `shared`, made one face - on the same surface measured from the
 * far side, so that the line between them is nowhere near where it starts. (The kernel's own merging of faces
 * leaves two pieces apart that lie either side of a seam.)
 */
function oneFace(oc: Any, a: Face, b: Face, shared: Edge[], size: number): Face | null {
  const rest = [...a.edges, ...b.edges].filter((e) => !shared.some((x) => x.isSame(e)));
  const loops = rings(rest, size * 1e-5);
  if (!loops?.length) return null;
  const ad = new oc.BRepAdaptor_Surface(a.wrapped, true);
  const g = a.geomType === "CYLINDRE" ? ad.Cylinder() : a.geomType === "CONE" ? ad.Cone() : ad.Sphere();
  const pos = g.Position();
  const ax = pos.Axis();
  try {
    g.Rotate(ax, Math.PI);
    const surface = a.geomType === "CYLINDRE" ? new oc.Geom_CylindricalSurface(g) : a.geomType === "CONE" ? new oc.Geom_ConicalSurface(g) : new oc.Geom_SphericalSurface(g);
    const wires = loops.map((ring) => {
      const mw = new oc.BRepBuilderAPI_MakeWire();
      try {
        for (const e of ring) mw.Add(e.wrapped);
        if (!mw.IsDone()) throw new Error("no wire");
        return mw.Wire();
      } finally {
        mw.delete();
      }
    });
    const maker = new oc.BRepBuilderAPI_MakeFace(surface, wires[0], true);
    try {
      for (const w of wires.slice(1)) maker.Add(w);
      if (!maker.IsDone()) return null;
      const fix = new oc.ShapeFix_Face(maker.Face());
      try {
        fix.SetPrecision(size * 1e-7);
        fix.Perform();
        fix.FixOrientation();
        const made = cast(fix.Face()) as Face;
        return made.geomType === a.geomType ? made : null;
      } finally {
        fix.delete();
      }
    } finally {
      maker.delete();
    }
  } finally {
    for (const o of [ax, pos, g, ad]) o.delete?.();
  }
}

function halved(oc: Any, body: Shape3D, plane: Cut, size: number): Shape3D | null {
  const L = size * 4 + len(sub(body.boundingBox.center as Vec3, plane.origin)) * 2 + 10;
  const y = cross(plane.normal, plane.x);
  const corner = (u: number, v: number): Vec3 => add(plane.origin, add(mul(plane.x, u * L), mul(y, v * L)));
  const sheet = makePolygon([corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)]);
  // (Each side taken as what the body has in common with that half of space: a round face comes out of that with no
  // seam where it does not go all the way round. Cut in place by the kernel's splitter, the seam stayed, an edge.)
  const side = (way: number) => body.clone().intersect(basicFaceExtrusion(sheet.clone(), new Vector(mul(plane.normal, way * L))) as Shape3D, { simplify: false } as never) as Shape3D;
  const pieces = [side(1), side(-1)].filter((p) => subShapes(p, "SOLID").length > 0);
  if (pieces.length < 2) return null;
  let whole = pieces[0];
  for (const p of pieces.slice(1)) whole = whole.fuse(p, { simplify: false } as never) as Shape3D;
  // The seam is still there in the half it was in, a line between two pieces of the round face: made one.
  {
    const fs = whole.faces;
    const es = fs.map((f) => f.edges);
    const onSeam = (e: Edge) => plane.seams.some((s) => [P(e.startPoint), P(e.pointAt(0.5)), P(e.endPoint)].every((p) => away(oc, p, s) <= size * 1e-5));
    const gone = new Set<number>();
    const made: Face[] = [];
    for (let i = 0; i < fs.length; i++)
      for (let j = i + 1; j < fs.length; j++) {
        if (gone.has(i) || gone.has(j) || !ROUND.has(fs[i].geomType) || fs[i].geomType !== fs[j].geomType) continue;
        const shared = es[i].filter((e) => es[j].some((x) => x.isSame(e)) && onSeam(e));
        if (!shared.length) continue;
        const one = oneFace(oc, fs[i], fs[j], shared, size);
        if (!one) return null;
        gone.add(i).add(j);
        made.push(one);
      }
    // (Still a seam of one face - the cut did not part it: nothing gained.)
    if (!made.length) return null;
    whole = makeSolid([...fs.filter((_, i) => !gone.has(i)).map((f) => f.clone()), ...made]) as unknown as Shape3D;
  }
  // Every face the cut went through made one again - but for the round ones: the lines it left on those stay.
  const inPlane = (p: Vec3) => Math.abs(dot(sub(p, plane.origin), plane.normal)) <= size * 1e-6;
  const faces = whole.faces;
  const edgesOf = faces.map((f) => f.edges);
  const keepers = whole.edges.filter((e) => {
    if (![P(e.startPoint), P(e.pointAt(0.5)), P(e.endPoint)].every(inPlane)) return false;
    const beside = faces.filter((_, i) => edgesOf[i].some((x) => x.isSame(e)));
    return beside.length === 2 && beside.every((f) => ROUND.has(f.geomType)) && beside[0].geomType === beside[1].geomType;
  });
  if (!keepers.length) return null;
  const u = new oc.ShapeUpgrade_UnifySameDomain(whole.wrapped, true, true, false);
  try {
    u.SetLinearTolerance(size * 1e-6);
    u.SetAngularTolerance(1e-6);
    for (const e of keepers) u.KeepShape(e.wrapped);
    u.Build();
    const made = cast(u.Shape()) as Shape3D;
    if (!shapeValid(made) || subShapes(made, "SOLID").length !== 1 || openEdges(made).length > 0) return null;
    const [v0, v1] = [measureVolume(body), measureVolume(made)];
    return Math.abs(v1 - v0) <= 1e-7 * Math.abs(v0) ? made : null;
  } finally {
    u.delete();
  }
}

/**
 * The body with no seam at the ends of `picked` (edges of the body), and the picked edges as they are on it - one
 * that the cut crossed, in its two pieces. Null where no seam is there, or it could not be done soundly.
 */
export function seamsAway(body: Shape3D, picked: Edge[]): { body: Shape3D; edges: Edge[] } | null {
  const oc = getOC() as Any;
  try {
    const size = sizeOf(body);
    const tol = size * 1e-6;
    // (An edge that closes on itself - a boss's whole rim - starts and ends on the seam by its nature, and the
    // kernel rounds it as it is: only edges with two ends count.)
    const ends = picked.flatMap((e) => [P(e.startPoint), P(e.endPoint)]).filter((_, i, all) => len(sub(all[i - (i % 2)], all[i - (i % 2) + 1])) > tol);
    let now = body;
    let done = 0;
    // (A face at a time, the body as it then is: at most a few - a round between two bosses.)
    for (let pass = 0; pass < 4; pass++) {
      const faces = now.faces;
      const edgesOf = faces.map((f) => f.edges);
      let cut: ReturnType<typeof cutFor> = null;
      for (let fi = 0; fi < faces.length && !cut; fi++) if (ROUND.has(faces[fi].geomType)) cut = cutFor(oc, now, fi, edgesOf, ends, tol);
      if (!cut) break;
      const next = halved(oc, now, cut, size);
      if (!next) break;
      now = next;
      done++;
    }
    if (!done) return null;
    // Each picked edge found again, whole or in its pieces: every edge that lies along one.
    const edges: Edge[] = [];
    for (const e of now.edges) {
      const pts = [P(e.startPoint), P(e.pointAt(0.5)), P(e.endPoint)];
      if (picked.some((m) => pts.every((p) => away(oc, p, m) <= tol * 10))) edges.push(e);
    }
    // (All of them still there: their lengths add up.)
    const total = (list: Edge[]) => list.reduce((s, e) => s + e.length, 0);
    if (Math.abs(total(edges) - total(picked)) > tol * 100 * Math.max(1, picked.length)) return null;
    return { body: now, edges };
  } catch {
    return null;
  }
}
