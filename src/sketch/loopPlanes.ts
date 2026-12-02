// A 3D Sketch's straight lines that lie flat together off the sketch's own plane - a triangle between three corners of
// a slanted face, the four sides of a box's face drawn as a wireframe - close shapes on that plane. Each such plane is
// a "loop plane" of the sketch: a sketch of its own as far as shapes go (its id `<sketch>~<key>`), its curves the lines
// lying on it, laid on it - so what they close lights up, is picked and extruded as any sketch's shapes are, square to
// that plane. (Pure: lines in, planes out; the engine says which way a plane faces.)

import type { PlaneDef, SketchEntity, Vec3 } from "../doc/types";
import { cross, dot, len, norm, scale, sub, toPlane, toWorld } from "../geom";
import { arrangement, pointInRegion } from "./regions";

/** Between a sketch's id and the key of one of its loop planes. */
export const LOOP = "~";
/** Whether a sketch id is a loop plane's. */
export const isLoop = (id: string): boolean => id.includes(LOOP);
/** The sketch a loop plane belongs to (a sketch's own id: itself). */
export const loopParent = (id: string): string => (isLoop(id) ? id.slice(0, id.indexOf(LOOP)) : id);
/** The lines a loop plane's key names (the first two of the sketch's lines on it). */
export const loopKeyLines = (id: string): string[] => (isLoop(id) ? id.slice(id.indexOf(LOOP) + 1).split("+") : []);

export interface LoopPlane {
  id: string;
  plane: PlaneDef;
  /** The lines lying on it, laid on it (each the sketch's line's id): straight splines, on the body they are drawn on. */
  entities: SketchEntity[];
}

/**
 * The loop planes of a sketch: each plane (not its own) on which three of its straight lines through space at least
 * lie, two of them meeting at a point, and close a shape. Its key: the first of the lines on it (in the order they were
 * drawn) and the first after that not along it - kept while lines are added, or moved on the plane. `facesIn` says
 * whether a plane, from a point inside one of its shapes, faces into the body it is drawn on: it is turned round then,
 * so a shape pulls out of the body.
 */
export function loopPlanes(sketchId: string, own: PlaneDef, entities: readonly SketchEntity[], facesIn?: (plane: PlaneDef, at: Vec3, body: string) => boolean): LoopPlane[] {
  const at = (e: Extract<SketchEntity, { kind: "spline" }>, k: number): Vec3 => {
    const w = toWorld(own, e.points[k]);
    const z = e.z?.[k] ?? 0;
    return [w[0] + own.normal[0] * z, w[1] + own.normal[1] * z, w[2] + own.normal[2] * z];
  };
  const lines = entities.flatMap((e) => (e.kind === "spline" && e.on && !e.construction && e.points.length === 2 ? [{ e, a: at(e, 0), b: at(e, 1) }] : []));
  if (lines.length < 3) return [];
  let size = 0;
  for (const l of lines) for (const k of [0, 1, 2]) size = Math.max(size, Math.abs(l.a[k] - lines[0].a[k]), Math.abs(l.b[k] - lines[0].a[k]));
  // (Taps on a flat face land on its picture, a few hundred-thousandths off it.)
  const tol = Math.max(size * 1e-5, 1e-5);
  const dir = (l: (typeof lines)[number]) => sub(l.b, l.a);
  const along = (u: Vec3, v: Vec3) => len(cross(u, v)) <= 1e-6 * len(u) * len(v);
  const meet = (p: (typeof lines)[number], q: (typeof lines)[number]) => [p.a, p.b].some((x) => [q.a, q.b].some((y) => len(sub(x, y)) < tol));
  const ownN = norm(own.normal);

  const found: { n: Vec3; d: number }[] = [];
  const out: LoopPlane[] = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const [p, q] = [lines[i], lines[j]];
      if (!meet(p, q) || along(dir(p), dir(q))) continue;
      let n = norm(cross(dir(p), dir(q)));
      // (One way for each plane, whichever two lines found it.)
      const lead = n.find((c) => Math.abs(c) > 1e-9) ?? 1;
      if (lead < 0) n = scale(n, -1);
      const d = dot(n, p.a);
      // (The sketch's own plane: its lines there are its own curves, their shapes its own.)
      if (Math.abs(dot(n, ownN)) > 1 - 1e-9 && Math.abs(d - dot(n, own.origin)) < tol) continue;
      if (found.some((g) => dot(g.n, n) > 1 - 1e-9 && Math.abs(g.d - d) < tol)) continue;
      found.push({ n, d });
      const onIt = lines.filter((l) => Math.abs(dot(n, l.a) - d) < tol && Math.abs(dot(n, l.b) - d) < tol);
      if (onIt.length < 3) continue;
      const first = onIt[0];
      const second = onIt.find((l) => !along(dir(first), dir(l)))!;
      const id = `${sketchId}${LOOP}${first.e.id}+${second.e.id}`;
      const make = (normal: Vec3): LoopPlane => {
        const plane: PlaneDef = { origin: first.a, normal, xDir: norm(dir(first)) };
        const ents = onIt.map(({ e, a, b }) => ({ id: e.id, kind: "spline", points: [toPlane(plane, a), toPlane(plane, b)], z: [0, 0], closed: false, mode: "fit", on: e.on }) as SketchEntity);
        return { id, plane, entities: ents };
      };
      let loop = make(n);
      const shapes = arrangement(loop.entities).regions;
      if (!shapes.length) continue;
      const inside = toWorld(loop.plane, pointInRegion(shapes[0]));
      const body = first.e.kind === "spline" ? first.e.on : undefined;
      if (body && facesIn?.(loop.plane, inside, body)) loop = make(scale(n, -1));
      out.push(loop);
    }
  }
  return out;
}
