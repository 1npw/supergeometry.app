// Edit Freeform steps: each holds the new cage of a freeform (or a Freeform
// Face step) made earlier. Before a rebuild - and wherever a freeform's cage
// is read - the steps that are on are put into what they edit, in order, so
// the shape is the last edit's; deleting or rolling back an edit gives the
// shape as it was before it.

import type { Feature, FreeformEditFeature, FreeformFeature, FreeformFollow, FreeformLog, Vec3 } from "./types";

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
    const p: Record<string, unknown> = { ...(was?.p ?? {}), ...e.patch };
    // (What it turned off: gone, not what an edit before it had.)
    for (const k of e.patch.unset ?? []) if ((e.patch as Record<string, unknown>)[k] === undefined) p[k] = undefined;
    patch.set(e.target, { p: p as FreeformEditFeature["patch"], exprs });
  }
  return features.map((f) => {
    if (f.type !== "freeform" && f.type !== "faceFreeform") return f;
    const m = patch.get(f.id);
    let out = m ? ({ ...f, ...m.p, unset: undefined } as T) : f;
    if (m?.p.follow) out = { ...out, exprs: { ...withoutFollow(f.exprs), ...m.exprs } };
    return withFollows(out);
  });
}

/**
 * What an Edit Freeform made before edits kept their own list did, worked out from how it left the cage: Add detail
 * (each one makes four faces of each), faces added or deleted, points moved, edges made sharp or smooth, Symmetry,
 * Thickness. (Not how: a move and a turn of the same points read alike.)
 */
export function editSummary(features: readonly Feature[], id: string): FreeformLog {
  const at = features.findIndex((f) => f.id === id);
  const e = features[at] as FreeformEditFeature | undefined;
  if (!e || e.type !== "freeformEdit") return [];
  const before = applyFreeformEdits(features.slice(0, at)).find((f) => f.id === e.target) as FreeformFeature | undefined;
  if (!before || before.type !== "freeform" || !before.cage) return [];
  const out: FreeformLog = [];
  const one = (op: string) => out.push({ op, n: 1 });
  const a = before.cage;
  const b = e.patch.cage;
  if (b) {
    let k = 0;
    while (k < 4 && a.faces.length * 4 ** (k + 1) <= b.faces.length) k++;
    if (k && a.faces.length * 4 ** k === b.faces.length) out.push({ op: "Add detail", n: k });
    else if (b.faces.length > a.faces.length) one(`Add ${b.faces.length - a.faces.length} faces`);
    else if (b.faces.length < a.faces.length) one(a.faces.length - b.faces.length > 1 ? `Delete ${a.faces.length - b.faces.length} faces` : "Delete face");
    else if (b.verts.length === a.verts.length) {
      const size = Math.max(1e-9, ...[0, 1, 2].map((i) => Math.max(...a.verts.map((v) => v[i])) - Math.min(...a.verts.map((v) => v[i]))));
      const moved = b.verts.filter((v, i) => Math.hypot(v[0] - a.verts[i][0], v[1] - a.verts[i][1], v[2] - a.verts[i][2]) > size * 1e-6).length;
      if (moved) one(moved > 1 ? `Move ${moved} points` : "Move point");
    }
    const key = (c: { creases?: [number, number][] }) => new Set((c.creases ?? []).map(([x, y]) => (x < y ? `${x},${y}` : `${y},${x}`)));
    if (b.faces.length === a.faces.length) {
      const ka = key(a);
      const kb = key(b);
      const sharp = [...kb].filter((x) => !ka.has(x)).length;
      const smooth = [...ka].filter((x) => !kb.has(x)).length;
      if (sharp) one(sharp > 1 ? `Sharp ${sharp} edges` : "Sharp edge");
      if (smooth) one(smooth > 1 ? `Smooth ${smooth} edges` : "Smooth edge");
    }
  }
  if (e.patch.symmetry && !before.symmetry) one("Symmetry");
  if ((e.patch.symmetryMore?.length ?? 0) > (before.symmetryMore?.length ?? 0)) one("Add mirror");
  if (("thickness" in e.patch || e.patch.unset?.includes("thickness")) && (e.patch.thickness ?? 0) !== (before.thickness ?? 0)) one("Thickness");
  return out;
}

/**
 * A move in an Edit Freeform's list (or a freeform's own, as it was made) typed again from History: `value` mm, or a
 * variable or formula (`expr`) that came to it, for the move to follow from now on. Its points move by the
 * difference in that step's cage and in every later edit's of the same freeform - none of which may have changed the
 * cage's points (Add detail, an edge loop): then it is refused, with why. In place, on `features`; null when done.
 */
export function retypeMove(features: Feature[], stepId: string, index: number, value: number, expr?: string): string | null {
  const step = features.find((f) => f.id === stepId) as (FreeformFeature | FreeformEditFeature) | undefined;
  const entry = step?.log?.[index];
  if (!step || !entry?.moves || entry.d === undefined || !entry.key) return "This change has no value to type";
  if (!Number.isFinite(value)) return "Not a length";
  const target = step.type === "freeform" ? step.id : step.target;
  const at = features.indexOf(step);
  // The cages that have the move in them: its own step's, and every later edit's of the same freeform.
  const later = features.slice(at + 1).filter((f): f is FreeformEditFeature => f.type === "freeformEdit" && f.target === target && !f.rolledBack);
  const cages = [step.type === "freeform" ? step.cage : step.patch.cage, ...later.map((e) => e.patch.cage)].filter((c): c is FreeformFeature["cage"] => !!c);
  if (cages.some((c) => cageKey(c) !== entry.key)) return "The cage's points changed after this move (Add detail, an edge loop, faces added or deleted) - it can't be typed again now";
  const k = value - entry.d;
  if (Math.abs(k) > 1e-12) {
    for (const c of cages)
      for (const [i, x, y, z] of entry.moves) {
        const v = c.verts[i];
        if (v) c.verts[i] = [v[0] + x * k, v[1] + y * k, v[2] + z * k];
      }
    // (Where the actions after it had their points before each: moved as much too.)
    const per = new Map(entry.moves.map(([i, x, y, z]) => [i, [x * k, y * k, z * k] as Vec3]));
    const by = (i: number): Vec3 => per.get(i) ?? [0, 0, 0];
    shiftPre(step.log!, index + 1, by);
    for (const l of later) if (l.log) shiftPre(l.log, 0, by);
  }
  entry.d = value;
  // The list of moves that follow a variable is the one of the last step that has one (else the freeform's own): the
  // move's entry there is changed, made or taken out.
  const chain = [features.find((f) => f.id === target) as FreeformFeature | undefined, ...features.filter((f): f is FreeformEditFeature => f.type === "freeformEdit" && f.target === target && !f.rolledBack)].filter((f): f is FreeformFeature | FreeformEditFeature => !!f);
  const holder = [...chain].reverse().find((f) => (f.type === "freeform" ? f.follow : f.patch.follow)) ?? chain[0];
  if (!holder) return null;
  const pre = holder.type === "freeform" ? "" : "patch.";
  const list: FreeformFollow[] = (holder.type === "freeform" ? holder.follow : holder.patch.follow) ?? [];
  const exprs: Record<string, string> = { ...(holder.exprs ?? {}) };
  const fi = entry.fid ? list.findIndex((f) => f.id === entry.fid) : -1;
  if (expr) {
    const id = entry.fid ?? `m${Date.now().toString(36)}${Math.round(Math.random() * 1e6).toString(36)}`;
    const fo: FreeformFollow = { moves: entry.moves, distance: value, at: value, key: entry.key, id };
    const n = fi >= 0 ? fi : list.length;
    list[n] = fo;
    exprs[`${pre}follow.${n}.distance`] = expr;
    entry.fid = id;
    entry.expr = expr;
  } else {
    if (fi >= 0) {
      // (Taken out: those after it move up one, their variables with them.)
      list.splice(fi, 1);
      for (let n = fi; n <= list.length; n++) {
        const next = exprs[`${pre}follow.${n + 1}.distance`];
        if (next !== undefined) exprs[`${pre}follow.${n}.distance`] = next;
        else delete exprs[`${pre}follow.${n}.distance`];
      }
    }
    delete entry.fid;
    delete entry.expr;
  }
  if (holder.type === "freeform") holder.follow = list.length ? list : undefined;
  else holder.patch.follow = list;
  holder.exprs = Object.keys(exprs).length ? exprs : undefined;
  return null;
}

/** Changes on an edit's list that leave the cage's points where they are: passed over when one before them is opened again. */
const STILL = /^(Symmetry|Add mirror|Sharp |Smooth |Sharp$|Smooth$|Thickness|Round edge|Square edge|Direction)/;

/**
 * Can change `index` of a freeform's list, or an Edit Freeform's, be opened again at its moment? It has to be a gimbal
 * action that kept how it was done (Move, Push, Turn, Scale, since they keep it), and not follow a variable; what came
 * after it - in its list, and every later edit of the same freeform - may not have changed the cage's points but by
 * such actions (the shape is taken back past them, and they are done again on top). Null: it can; else why not.
 */
export function reopenWhyNot(features: readonly Feature[], stepId: string, index: number): string | null {
  const step = features.find((f) => f.id === stepId) as (FreeformFeature | FreeformEditFeature) | undefined;
  const log = step?.log;
  const entry = log?.[index];
  if (!step || !log || !entry) return "That change is gone";
  if (!entry.g || !entry.pre || !entry.key) return "This change was made before changes kept how they were done: it can't be opened by itself (tap its edit to open that)";
  if (entry.expr) return `It follows a variable (${entry.expr}): change the variable to change it`;
  const cage = step.type === "freeform" ? step.cage : step.patch.cage;
  if (!cage || cageKey(cage) !== entry.key) return "The cage's points changed after it (Add detail, an edge loop, faces added or deleted): it can't be opened again now";
  for (const e of log.slice(index + 1)) {
    if (e.g && e.pre) {
      if (e.expr) return `"${e.op}" after it follows a variable: change that one's variable, or open the whole edit`;
      continue;
    }
    if (!STILL.test(e.op)) return `"${e.op}" after it changed the cage's points: it can't be opened again now (tap its edit to open that)`;
  }
  const target = step.type === "freeform" ? step.id : step.target;
  const at = features.indexOf(step);
  for (const l of features.slice(at + 1)) {
    if (l.type !== "freeformEdit" || l.target !== target || l.rolledBack || !l.patch.cage) continue;
    if (cageKey(l.patch.cage) !== entry.key) return `${l.name} after it changed the cage's points: it can't be opened again now`;
  }
  return null;
}

/** The cage's points (as kept) just after change `index` of its list: the gimbal actions after it taken back, last first. */
export function pointsAfter(verts: readonly Vec3[], log: FreeformLog, index: number): Vec3[] {
  const out = verts.map((v) => [...v] as Vec3);
  for (let k = log.length - 1; k > index; k--) for (const [i, x, y, z] of log[k].pre ?? []) if (out[i]) out[i] = [x, y, z];
  return out;
}

/**
 * A step's cage changed from `before` to `after` (a change in it opened again): every later edit of the same freeform
 * that is on gets the same change - each point moved by as much. In place, on `features`.
 */
export function carryChange(features: Feature[], stepId: string, before: readonly Vec3[], after: readonly Vec3[]): void {
  const step = features.find((f) => f.id === stepId) as (FreeformFeature | FreeformEditFeature) | undefined;
  if (!step) return;
  const target = step.type === "freeform" ? step.id : step.target;
  const by = (i: number): Vec3 => (after[i] && before[i] ? [after[i][0] - before[i][0], after[i][1] - before[i][1], after[i][2] - before[i][2]] : [0, 0, 0]);
  for (const l of features.slice(features.indexOf(step) + 1)) {
    if (l.type !== "freeformEdit" || l.target !== target || l.rolledBack || !l.patch.cage || l.patch.cage.verts.length !== after.length) continue;
    l.patch.cage = { ...l.patch.cage, verts: l.patch.cage.verts.map((v, i) => [v[0] + by(i)[0], v[1] + by(i)[1], v[2] + by(i)[2]] as Vec3) };
    // (Where its actions' points were before each: moved as much too - taken back from the old places, a change
    // opened there again was done on the shape as it was before this one.)
    if (l.log) shiftPre(l.log, 0, by);
  }
}

/** The places the actions from `from` on had their points at before them, each point moved by `by(point)`. */
function shiftPre(log: FreeformLog, from: number, by: (i: number) => Vec3): void {
  for (const e of log.slice(from))
    if (e.pre)
      e.pre = e.pre.map(([i, x, y, z]) => {
        const d = by(i);
        return [i, x + d[0], y + d[1], z + d[2]];
      });
}

/** One step as its edits leave it (up to and with the edit `upto`, when given). */
export function editedStep<T extends Feature>(features: readonly Feature[], id: string, upto?: string): T | undefined {
  const end = upto ? features.findIndex((f) => f.id === upto) + 1 : features.length;
  return applyFreeformEdits(features.slice(0, end > 0 ? end : features.length)).find((f) => f.id === id) as T | undefined;
}
