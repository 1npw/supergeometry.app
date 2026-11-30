// Edit Freeform steps: each holds the new cage of a freeform (or a Freeform
// Face step) made earlier. Before a rebuild - and wherever a freeform's cage
// is read - the steps that are on are put into what they edit, in order, so
// the shape is the last edit's; deleting or rolling back an edit gives the
// shape as it was before it.

import type { Feature, FreeformEditFeature, FreeformFeature, Vec3 } from "./types";

/** A cage's points and faces counted: which cage a variable's moves were made for. */
export function cageKey(c: { verts: Vec3[]; faces: number[][] }): string {
  let h = 0;
  for (const q of c.faces) for (const i of q) h = (h * 31 + i + 1) | 0;
  return `${c.verts.length}/${c.faces.length}/${h}`;
}

/** The expressions not about the moves that follow a variable. */
function withoutFollow(exprs: Record<string, string> | undefined): Record<string, string> {
  return Object.fromEntries(Object.entries(exprs ?? {}).filter(([k]) => !k.startsWith("follow.")));
}

/**
 * A freeform with the moves that follow a variable put in: its points moved by how far each variable is now from
 * where it was when the cage was kept - and those moves then kept at where it is now (the cage as it is, nothing more
 * to add to it).
 */
function withFollows<T extends Feature>(f: T): T {
  const ff = f as unknown as FreeformFeature;
  if (ff.type !== "freeform" || !ff.follow?.length) return f;
  const key = cageKey(ff.cage);
  const verts = ff.cage.verts.map((v) => [...v] as Vec3);
  for (const fo of ff.follow) {
    const k = fo.distance - fo.at;
    if (fo.key !== key || !Number.isFinite(k) || Math.abs(k) < 1e-12) continue;
    for (const [i, x, y, z] of fo.moves) if (verts[i]) verts[i] = [verts[i][0] + x * k, verts[i][1] + y * k, verts[i][2] + z * k];
  }
  return { ...f, cage: { ...ff.cage, verts }, follow: ff.follow.map((fo) => ({ ...fo, at: fo.distance })) } as T;
}

/** The steps with their edits put in (the edit steps themselves stay, doing nothing more). */
export function applyFreeformEdits<T extends Feature>(features: readonly T[]): T[] {
  const edits = features.filter((f): f is T & FreeformEditFeature => f.type === "freeformEdit" && !f.suppressed && !f.rolledBack);
  if (!edits.length && !features.some((f) => f.type === "freeform" && (f as unknown as FreeformFeature).follow?.length)) return features as T[];
  // (An edit that keeps moves following a variable has the whole list of them, and their variables: those of the edits
  // before are replaced.)
  const patch = new Map<string, { p: FreeformEditFeature["patch"]; exprs?: Record<string, string> }>();
  for (const e of edits) {
    const was = patch.get(e.target);
    let exprs = was?.exprs;
    if (e.patch.follow) {
      exprs = {};
      for (const [k, v] of Object.entries(e.exprs ?? {})) if (k.startsWith("patch.follow.")) exprs[k.slice("patch.".length)] = v;
    }
    patch.set(e.target, { p: { ...(was?.p ?? {}), ...e.patch }, exprs });
  }
  return features.map((f) => {
    if (f.type !== "freeform" && f.type !== "faceFreeform") return f;
    const m = patch.get(f.id);
    let out = m ? ({ ...f, ...m.p } as T) : f;
    if (m?.p.follow) out = { ...out, exprs: { ...withoutFollow(f.exprs), ...m.exprs } };
    return withFollows(out);
  });
}

/** One step as its edits leave it (up to and with the edit `upto`, when given). */
export function editedStep<T extends Feature>(features: readonly Feature[], id: string, upto?: string): T | undefined {
  const end = upto ? features.findIndex((f) => f.id === upto) + 1 : features.length;
  return applyFreeformEdits(features.slice(0, end > 0 ? end : features.length)).find((f) => f.id === id) as T | undefined;
}
