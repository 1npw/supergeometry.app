// Body draw's steps follow its lines: a sketch with lines drawn on a body has a Body draw step for that body (it lays
// them onto the faces and splits them), and none for a body nothing of it is drawn on any more. (Pure: steps in,
// steps out.)

import type { BodyDrawFeature, Feature, SketchEntity } from "./types";

/** The bodies a sketch's lines are drawn on (Body draw). */
export function drawnOn(entities: readonly SketchEntity[]): string[] {
  return [...new Set(entities.flatMap((e) => (e.kind === "spline" && e.on ? [e.on] : [])))];
}

/** Whether the sketch's Body draw steps are not yet the ones its lines need. */
export function bodyDrawsChange(features: readonly Feature[], sketchId: string, entities: readonly SketchEntity[]): boolean {
  const want = drawnOn(entities).sort();
  const have = features.flatMap((f) => (f.type === "bodyDraw" && f.sketch === sketchId ? [f.body] : [])).sort();
  return JSON.stringify(want) !== JSON.stringify(have);
}

/**
 * The steps with the sketch's Body draw steps as its lines need them: one for each body drawn on - put in right after
 * the sketch (after its other Body draw steps), or last if the body is made only after the sketch - and the ones for a
 * body nothing is drawn on any more taken out.
 */
export function syncBodyDraws(features: Feature[], sketchId: string, entities: readonly SketchEntity[], make: (body: string) => BodyDrawFeature): Feature[] {
  const on = drawnOn(entities);
  let out = features.filter((f) => !(f.type === "bodyDraw" && f.sketch === sketchId && !on.includes(f.body)));
  const have = new Set(out.flatMap((f) => (f.type === "bodyDraw" && f.sketch === sketchId ? [f.body] : [])));
  for (const body of on) {
    if (have.has(body)) continue;
    let at = out.findIndex((f) => f.id === sketchId);
    if (at < 0) continue;
    while (at + 1 < out.length && out[at + 1].type === "bodyDraw" && (out[at + 1] as BodyDrawFeature).sketch === sketchId) at++;
    // (A body made after the sketch - the sketch opened again from History: last, where the body is there.)
    if (out.findIndex((f) => f.id === body) > at) at = out.length - 1;
    out = [...out.slice(0, at + 1), make(body), ...out.slice(at + 1)];
  }
  return out;
}
