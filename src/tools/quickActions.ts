// Quick actions: a short row of round buttons right beside whatever is
// picked - on the model a face, an edge, a point, a body, a sketch's shape, a
// plane, an axis, an image; in a sketch its curves and points - with the two
// tools most likely next for it (a flat face: Sketch, Move; a round one:
// Thread, Fillet; an edge: Chamfer, Move; a body: Fillet, Mirror; a sketch's
// curves: Construction, Delete). The most likely of all already has its handle
// on it (a face's arrow, an edge's fillet dot, a gimbal): these are the next
// ones. On the model the row ends with Delete and More, which opens every
// other tool the pick has (Shell among them); they are the very tools the line
// at the bottom offers for the pick (the same ToolItems).
//
// Settings > Quick buttons switches them off: none are made then, for a pick or
// for a tool's own choices (Extrude's Add and Cut beside the face), and the
// line at the bottom is where the tools are.

import type { Vec3 } from "../doc/types";
import { settings } from "../settings";
import { icons } from "../ui/icons";
import type { ToolItem } from "../ui/ui";
import type { Viewport } from "../view/viewport";
import { clampToFree, type DimWidget } from "./annotate";
import { isCoarse } from "../device";

/**
 * Where the last press on the page was (not one on these buttons), and when: the press that made the pick. The buttons
 * stand beside the middle of what was picked - a face's, an edge's, a body's - which can be right where it was clicked:
 * the second click of a double click (the whole body) or the next pick then landed on a button.
 */
let lastPress: { x: number; y: number; t: number } | null = null;
if (typeof window !== "undefined")
  window.addEventListener(
    "pointerdown",
    (e) => {
      if (!(e.target instanceof Element && e.target.closest(".quick-actions"))) lastPress = { x: e.clientX, y: e.clientY, t: performance.now() };
    },
    true,
  );
/**
 * How far the buttons keep from that press, on every side: well out of the way of the cursor still resting there (a
 * double click's second click, the next pick, a small slip), a finger's width and more on a touch screen. (44 px was
 * still felt as right under the cursor.)
 */
const CLEAR_OF_PRESS = isCoarse ? 72 : 100;

/** By kind of pick: the tools to offer, best first (the first two there are and can be used now). */
export const QUICK = {
  // (A freeform surface's face: Edit Freeform first - shaping it again is what it is for.)
  // (One of them in the row - a flat face's Sketch; Move/Rotate Face first under More. A round face's Thread is not in
  // the row but first under More, the row then only More and Delete.)
  face: ["editFreeform", "thread", "sketch", "fillet", "thicken"],
  // (Fillet first, before Chamfer. Its dot is on the edge to drag as well.)
  edge: ["fillet", "chamfer", "move", "thread", "connect"],
  // (Move first - it is what its gimbal does - then 3D Sketch, then Delete.)
  vertex: ["moveVertex", "sketch3d", "delete"],
  // (A body that is, or began as, a freeform: Edit Freeform first.)
  body: ["editFreeform", "fillet", "mirror"],
  profile: ["extrude", "revolve"],
  plane: ["sketch", "plane"],
  axis: ["delete"],
  image: ["scale", "delete"],
  // In a sketch: its picked curves and points (the sketch tool's own buttons).
  // (Constraints between them: its button opens the ones that fit what is picked.)
  curve: ["construction", "constraints", "variable", "delete"],
  point: ["delete"],
} satisfies Record<string, string[]>;

export type QuickKind = keyof typeof QUICK;

export interface QuickPlace {
  /** The pick's outward normal (a face's, a shape's): they go the other way from its arrow on the screen. */
  facing?: Vec3;
  /** Turned away (seen from behind): hidden (a body's face; a sketch's shape is seen from both sides). */
  hideBack?: boolean;
  /** How far from the point (px): further for a gimbal round it. */
  gap?: number;
}

/**
 * Under More: one order for every pick - a face, an edge, a point, a body, a freeform's - in this order. One the pick
 * has no use for is left out and those after it move up; what is not named here comes after, as the pick lists it.
 * (Each line: the ids one name goes by on a face, an edge, a body.) Thread, Move, Extrude, Fillet and Chamfer first: a
 * round face's Thread, a face's, an edge's, a body's or a point's Move, a flat face's Extrude right after it, then
 * rounding and bevelling. Color and Fade always last, after the tools named here and those not (see `LAST`).
 */
const MORE_GROUPS: string[][][] = [
  // What changes the thing picked itself: where it is, its shape, its size.
  [["thread"], ["move", "moveVertex"], ["extrude"], ["moveBody"], ["fillet"], ["chamfer"], ["offsetFace", "offsetEdge", "offsetFromEdge", "offset"], ["scale"]],
  // What is cut from the body or built on it.
  [["split"], ["shell"], ["thick"], ["replace"]],
  // What is made from the pick: a plane first (a face picked, it is the one wanted most), a body or a surface
  // (Freeform and Connect together), an axis, lines.
  [["plane", "planePerp", "planeEdge"], ["loft"], ["revolve"], ["sweep"], ["faceFreeform", "editFreeform", "freeform"], ["connect"], ["axis"], ["projs", "proje"]],
  // A part's own features, a row of their own: second to last.
  [["hole"], ["lip"], ["boss"], ["snap"]],
  // Copies of it, and where it stands (and whatever is not named here).
  [["pattern"], ["mirror"], ["rotate"], ["translate"], ["scaleEdge"]],
];
const MORE_ORDER: string[][] = MORE_GROUPS.flat();
const MORE_PLACE = new Map(MORE_ORDER.flatMap((ids, i) => ids.map((id) => [id, i] as const)));
/** Which group a place in the order is in (the groups stand apart under More, a grey line between them). */
const GROUP_OF_PLACE: number[] = MORE_GROUPS.flatMap((g, gi) => g.map(() => gi));
/** The very last under More, in this order: how a body looks, after all that changes it. (Named in the order above,
 * a tool it did not name came after them.) */
const LAST = ["color", "opacity", "material"];

/** A tool's place under More: by the order above; one it does not name, after them all; Color and Fade last. */
function placeUnderMore(it: ToolItem): number {
  if (LAST.includes(it.id)) return MORE_ORDER.length + 1 + LAST.indexOf(it.id);
  return MORE_PLACE.get(it.id === "patl" || it.id === "patc" ? "pattern" : it.id) ?? MORE_ORDER.length;
}
/** ... and its group: those of the order, the last of them for a tool not named, and one more for Color and Fade. */
function groupUnderMore(it: ToolItem): number {
  const place = placeUnderMore(it);
  return place > MORE_ORDER.length ? MORE_GROUPS.length : (GROUP_OF_PLACE[place] ?? MORE_GROUPS.length - 1);
}

/**
 * How often each tool has been started from these buttons, kept on this device only: the ones used most are
 * lit a little under More, the most used the most - a hint of where to look, nothing more.
 */
const USE_KEY = "sg-quick-use";
let uses: Record<string, number> | null = null;
function useCounts(): Record<string, number> {
  if (uses) return uses;
  uses = {};
  try {
    const kept = JSON.parse(localStorage.getItem(USE_KEY) ?? "{}");
    if (kept && typeof kept === "object") for (const [k, v] of Object.entries(kept)) if (typeof v === "number" && v > 0) uses[k] = v;
  } catch {
    // (No storage here, or not ours: counted for this visit only.)
  }
  return uses;
}
function countUse(id: string): void {
  const u = useCounts();
  u[id] = (u[id] ?? 0) + 1;
  // (What was used long ago fades beside what is used now.)
  if (u[id] > 200) for (const k of Object.keys(u)) u[k] = Math.floor(u[k] / 2);
  try {
    localStorage.setItem(USE_KEY, JSON.stringify(u));
  } catch {
    // (Not kept: nothing lost but the hint.)
  }
}
/** How much a tool is used beside the most used one, 0 to 1 (a button that opens kinds: its kinds together). Used once: not yet. */
function usedShare(it: ToolItem): number {
  const u = useCounts();
  const most = Math.max(0, ...Object.values(u));
  const n = it.run ? (u[it.id] ?? 0) : (it.children ?? []).reduce((s, k) => s + (u[k.id] ?? 0), 0);
  return most >= 2 && n >= 2 ? Math.min(1, n / most) : 0;
}

/** At most this many: only the important things (the rest is under More at the row's end). */
const MOST = 2;
/**
 * An edge has three: Fillet, Chamfer and Move/Rotate Edge. Move/Rotate Edge is for one straight edge: with a curved one, or several, it is not
 * offered and the row is the two.
 */
const MOST_OF: Partial<Record<QuickKind, number>> = { face: 1, edge: 3, curve: 4 };

export class QuickActions {
  private readonly box = document.createElement("div");
  private readonly hook = () => this.layout();
  /** The window's size changed (a phone's buttons are smaller): the names are fitted to the buttons as they are now. */
  private readonly refit = () => (fitNames(this.box), this.layout());
  /**
   * A colour just tapped: the pick's buttons are made again (the one in use lit), and they come back with the
   * same choices open, so another colour is one tap more.
   */
  private static reopen: { id: string; until: number } | null = null;

  /** `items`: what the pick offers (the wheel's own list, its kinds' items too); `at`: the point it is shown beside. */
  static show(view: Viewport, kind: QuickKind, items: ToolItem[], at: Vec3, place: QuickPlace = {}, all = false): QuickActions | null {
    // (Switched off in Settings: none, whatever is picked.)
    if (!settings.value.quickButtons) return null;
    const byId = new Map<string, ToolItem>();
    const walk = (its: ToolItem[]) => {
      for (const it of its) {
        if (!byId.has(it.id)) byId.set(it.id, it);
        if (it.children?.length) walk(it.children);
      }
    };
    walk(items);
    const picked = (QUICK[kind] as readonly string[]).map((id) => byId.get(id)).filter((it): it is ToolItem => !!it && !it.disabled && (!!it.run || !!it.children?.length) && (!it.beta || it.id === "editFreeform")).slice(0, MOST_OF[kind] ?? MOST);
    if (!all) return picked.length ? new QuickActions(view, picked, at, place) : null;
    // An edge or a body: only More, then Delete - their tools all under More (an edge's Fillet, Chamfer and Move first
    // there, a body's Move, Fillet and Chamfer). A face: its one tool (a flat face's Sketch), then More, then Delete -
    // More always right before Delete, where it was.
    // A face, edge or point of a freeform: Edit Freeform, More, Delete - the rest (a point's Move too) under More.
    const freeIt = kind === "face" || kind === "edge" || kind === "vertex" ? byId.get("editFreeform") : undefined;
    const free = freeIt && !freeIt.disabled && !!freeIt.run ? freeIt : undefined;
    const moreByDelete = kind === "edge" || kind === "body" || kind === "face" || !!free;
    // (A face keeps only a flat one's Sketch or a freeform one's Edit Freeform in the row: a round face's Thread, a
    // curved side's Fillet go under More, the row then only More and Delete.)
    // (A freeform's point: Edit Freeform alone - it is moved there, and Delete removed nothing.)
    if (free && kind === "vertex") return new QuickActions(view, [free], at, place);
    if (free) picked.splice(0, picked.length, free);
    else if (kind === "edge" || kind === "body" || (kind === "face" && !["sketch", "editFreeform"].includes(picked[0]?.id ?? ""))) picked.length = 0;
    // On the model: Delete beside them, and a last button that opens every other tool the pick has. The few most likely
    // stay the row; the rest come up under it only when asked for, so nothing is crowded.
    const usable = (it: ToolItem | undefined): it is ToolItem => !!it && !it.disabled && !!it.run;
    // An edge: Move/Rotate Edge in the row, first - then More, then Delete. (A curved edge, or several picked: it
    // cannot be moved so, and the row is More and Delete.) Scale Edge is under More, in its last row.
    if (!free && kind === "edge") {
      const mv = byId.get("move");
      if (usable(mv)) picked.push(mv);
    }
    const del = [byId.get("delete"), byId.get("deleteBody")].find(usable);
    const row = del && !picked.includes(del) ? [...picked, del] : picked;
    const rest: ToolItem[] = [];
    // (Beside a corner, not Move/Rotate Body: it moves the whole body, which is not what a corner was picked for.
    // It is still under Transform on the line.)
    // (A body's own Color and Fade are there too: each a button opening its choices in the same card.)
    const choosers = kind === "body" ? ["color", "opacity"] : [];
    const skip = new Set(["deselect", "reveal", "wholePattern", ...["color", "opacity"].filter((id) => !choosers.includes(id)), ...(kind === "vertex" ? ["move"] : [])]);
    const gather = (its: ToolItem[]) => {
      for (const it of its) {
        if (!it.label || it.id.startsWith("---") || skip.has(it.id) || it.disabled) continue;
        // (A tool that starts by itself is one button, its kinds a tap further inside it; a bare group is its tools.)
        if (it.run || (choosers.includes(it.id) && it.children?.length)) {
          if (!row.includes(it) && !rest.some((r) => r.label === it.label) && !row.some((r) => r.label === it.label)) rest.push(it);
        } else if (it.children?.length) gather(it.children);
      }
    };
    gather(items);
    // The two patterns are one button, Pattern: its two kinds open in the card (one place in the list, not two).
    const pats = rest.filter((r) => r.id === "patl" || r.id === "patc");
    if (pats.length === 2) {
      // (Its two kinds by their own names - both were "Pattern" once the button's name was shortened.)
      const named = pats.map((p) => ({ ...p, label: p.id === "patl" ? "Linear" : "Circular" }));
      rest.splice(rest.indexOf(pats[0]), 1, { id: "pattern", label: "Pattern", icon: pats[0].icon, children: named });
      rest.splice(rest.indexOf(pats[1]), 1);
    }
    // Each in its place (a sort that keeps the order of those it has no place for).
    const rankOf = placeUnderMore;
    const sorted = rest.map((it, i) => ({ it, i })).sort((a, b) => rankOf(a.it) - rankOf(b.it) || a.i - b.i).map((x) => x.it);
    rest.splice(0, rest.length, ...sorted);
    // (Just one more: it is a button of the row, before Delete - a More that opens a single button is a tap wasted. Not
    // beside a freeform's point, edge or face: its row is always Edit Freeform, More, Delete.)
    if (rest.length === 1 && rest[0].run && !free) {
      const one = rest.pop()!;
      row.splice(del && row.includes(del) ? row.indexOf(del) : row.length, 0, one);
    }
    return row.length || rest.length ? new QuickActions(view, row, at, place, rest, moreByDelete) : null;
  }

  /** These very buttons (a tool's own choices, the one in use lit), beside `at`. None with Quick buttons switched off. */
  static of(view: Viewport, items: ToolItem[], at: Vec3, place: QuickPlace = {}): QuickActions | null {
    return settings.value.quickButtons ? new QuickActions(view, items, at, place) : null;
  }

  private readonly facing?: Vec3;
  private press?: [number, number];
  private more?: HTMLButtonElement;
  private grid!: HTMLElement;
  private held: DimWidget | null = null;
  /** Where the card stood, from the pick's place on the screen, when More was last shut: open, it stays there. */
  private spot: [number, number] | null = null;
  private shutH: [number, number] | null = null;

  /**
   * The pick's value box (a face's thickness, a line's length) is the top of this card, the buttons under it: one
   * window for the pick, not a box and a row each finding its own place. Null: the box is by itself again.
   */
  hold(dim: DimWidget | null): void {
    if (this.held === dim) return;
    this.held?.dockIn(null);
    this.held = dim;
    dim?.dockIn(this.box);
    this.box.classList.toggle("has-value", !!dim);
    this.layout();
  }

  private constructor(
    private readonly view: Viewport,
    items: ToolItem[],
    private readonly at: Vec3,
    private readonly place: QuickPlace,
    rest: ToolItem[] = [],
    moreByDelete = false,
  ) {
    this.facing = place.facing;
    // (The press that made this pick: a second ago or less. Kept as it was - the buttons never run from the cursor.)
    if (lastPress && performance.now() - lastPress.t < 1000) this.press = [lastPress.x, lastPress.y];
    this.box.className = "quick-actions";
    const button = (it: ToolItem) => {
      const b = document.createElement("button");
      b.className = `quick-action${it.active ? " on" : ""}${it.id === "delete" || it.id === "deleteBody" ? " danger" : ""}`;
      b.title = it.shortcut ? `${it.label} (${it.shortcut})` : it.label;
      b.setAttribute("aria-label", it.label);
      // (Which tool it is, for the picture of what it does: ui/toolDemo.ts.)
      b.dataset.tool = it.id;
      const icon = icons[it.icon as keyof typeof icons];
      const glyph = document.createElement("i");
      glyph.className = "quick-glyph";
      glyph.textContent = it.glyph ?? "";
      b.innerHTML = `${it.swatch ? `<i class="quick-swatch" style="background:${it.swatch}"></i>` : it.glyph ? "" : (icon ?? "")}<span>${shortName(it.label)}</span>`;
      if (it.glyph) b.prepend(glyph);
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        // (A button of the row with choices: tapped again, they close.)
        if (!it.run && it.children?.length) {
          if (chosen === it.id && !grid.hidden && !rest.some((r) => r.id === it.id)) return close();
          choose(it);
        } else {
          if (it.run && !it.swatch) countUse(it.id);
          it.run?.();
        }
      });
      return b;
    };
    /** A button under More: lit a little by how much its tool is used. */
    const restButton = (it: ToolItem) => {
      const b = button(it);
      const share = usedShare(it);
      if (share > 0) {
        b.classList.add("used");
        b.style.setProperty("--used", share.toFixed(2));
      }
      return b;
    };
    let chosen: string | null = null;
    const close = () => {
      chosen = null;
      // (Back from a tool's kinds: the tools again as More shows them - in their groups.)
      if (rest.length) grid.replaceChildren(...grouped());
      else grid.hidden = true;
      fitNames(grid);
      this.layout();
    };
    // A button with choices (Color, Fade): the card shows them in place of the rest, a Back first.
    const choose = (it: ToolItem) => {
      const back = document.createElement("button");
      back.className = "quick-action";
      back.title = "Back to the other tools";
      back.setAttribute("aria-label", "Back");
      back.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg><span>Back</span>`;
      back.addEventListener("click", (e) => {
        e.stopPropagation();
        close();
      });
      const kids = (it.children ?? []).filter((k) => k.label && !k.id.startsWith("---")).map((k): ToolItem => ({
        ...k,
        run: k.run && (() => {
          // (For the moment it takes the buttons to be made again - at once, when the choice took. A choice that
          // made nothing - refused, or a list opened - left it standing a second and a half, and the next thing
          // picked came up with these choices open by themselves.)
          QuickActions.reopen = { id: it.id, until: performance.now() + 300 };
          k.run!();
        }),
      }));
      chosen = it.id;
      grid.hidden = false;
      grid.replaceChildren(back, ...kids.map(button));
      fitNames(grid);
      this.layout();
    };
    // The tools under More, group by group: a grey line across between one group and the next, each group starting
    // a row of its own.
    const grouped = (): HTMLElement[] => {
      const out: HTMLElement[] = [];
      let last = -1;
      for (const it of rest) {
        const g = groupUnderMore(it);
        if (last >= 0 && g !== last) {
          const line = document.createElement("div");
          line.className = "quick-sep";
          out.push(line);
        }
        last = g;
        out.push(restButton(it));
      }
      return out;
    };
    const grid = document.createElement("div");
    grid.className = "quick-rest";
    grid.hidden = true;
    this.grid = grid;
    const row = document.createElement("div");
    row.className = "quick-row";
    for (const it of items) row.append(button(it));
    this.box.append(row);
    if (rest.length) {
      // The rest of what the pick offers: under the row, opened by its last button (and shut by it again).
      const more = document.createElement("button");
      more.className = "quick-action quick-more";
      more.title = "Every other tool for this";
      more.setAttribute("aria-label", "More tools for this");
      more.innerHTML = `${icons.more ?? ""}<span>More</span>`;
      grid.append(...grouped());
      more.addEventListener("click", (e) => {
        e.stopPropagation();
        // (Opened again after a list of choices was up in it - Color's: the tools again, as More says.)
        if (grid.hidden && chosen) {
          chosen = null;
          grid.replaceChildren(...grouped());
        }
        grid.hidden = !grid.hidden;
        more.classList.toggle("on", !grid.hidden);
        fitNames(grid);
        this.layout();
      });
      // (Right before Delete: a pick's one tool, More, Delete - or More and Delete alone. Else last, after Delete.)
      const del = moreByDelete ? items.findIndex((it) => it.id === "delete" || it.id === "deleteBody") : -1;
      if (del >= 0) row.insertBefore(more, row.children[del]);
      else row.append(more);
      this.more = more;
    }
    this.box.append(grid);
    const again = QuickActions.reopen;
    QuickActions.reopen = null;
    const was = again && performance.now() < again.until ? [...items, ...rest].find((r) => r.id === again.id && !r.run && r.children?.length) : undefined;
    if (was) {
      if (rest.includes(was)) this.more?.classList.add("on");
      choose(was);
    }
    // A press on them is theirs: never a pick on the model behind, nor the view turning.
    this.box.addEventListener("pointerdown", (e) => e.stopPropagation());
    document.body.append(this.box);
    view.frameHooks.add(this.hook);
    window.addEventListener("resize", this.refit);
    // A value box put up after them (a flat face's thickness, shown a moment after the pick), or taken away: placed
    // again at once, off it. (Placed only when the view was drawn again, they could stay on top of it.)
    this.boxWatch.observe(document.body, { childList: true });
    // (And its own value box gone - the tool that had it took it away: the card is as small as its buttons again.)
    this.boxWatch.observe(this.box, { childList: true });
    fitNames(this.box);
    this.layout();
  }

  /** Below the point, clear of the handle on it (moved on with the view: only when the view is drawn again). */
  private layout(): void {
    const s = this.view.toScreen(this.at);
    let shown = !!s;
    if (s && this.facing && this.place.hideBack !== false) {
      const v = this.view.cam.viewDir();
      if (v.x * this.facing[0] + v.y * this.facing[1] + v.z * this.facing[2] > 0.05) shown = false;
    }
    this.box.hidden = !shown;
    if (!s || !shown) return;
    const hw = this.box.offsetWidth / 2;
    // More open: placed as it is with More shut, and what More shows goes down from there - the value and the row
    // stay where they were under the finger.
    const full = this.box.offsetHeight;
    let shut = full;
    if (!this.grid.hidden) {
      const cs = getComputedStyle(this.box);
      const n = (v: string) => parseFloat(v) || 0;
      shut = this.grid.offsetTop - n(cs.rowGap) + n(cs.paddingBottom) + n(cs.borderTopWidth) + n(cs.borderBottomWidth);
    }
    // (As it was measured shut, where it was: worked out from what is open it came a pixel off, and the card stepped.)
    if (this.grid.hidden) this.shutH = [full, this.box.childElementCount];
    else if (this.shutH && this.shutH[1] === this.box.childElementCount) shut = this.shutH[0];
    const hh = shut / 2;
    const put = (x: number, y: number) => {
      let top = y - hh;
      if (full > shut) {
        // (Up only as far as it takes for all of it to be on the screen.)
        const c = clampToFree([x, top + full / 2], hw, full / 2);
        x = c[0];
        top = Math.min(top, c[1] - full / 2);
      }
      this.box.style.transform = `translate(${Math.round(x - hw)}px, ${Math.round(top)}px)`;
    };
    if (!this.grid.hidden && this.spot) return put(s[0] + this.spot[0], s[1] + this.spot[1]);
    // (A face's arrow points out along its normal: they go the other way on the screen, not under it.)
    const first: [number, number][] = [];
    // (The arrow's head, where it is taken hold of: see `offArrow`.)
    let head: [number, number] | null = null;
    if (this.facing) {
      const k = this.view.cam.worldPerPixel(this.view.height) * 64;
      const tip = this.view.toScreen([this.at[0] + this.facing[0] * k, this.at[1] + this.facing[1] * k, this.at[2] + this.facing[2] * k]);
      head = tip;
      const dx = tip ? s[0] - tip[0] : 0;
      const dy = tip ? s[1] - tip[1] : 0;
      const l = Math.hypot(dx, dy);
      if (l > 8) {
        const d = Math.abs((dx / l) * hw) + Math.abs((dy / l) * hh) + (this.place.gap ?? 34);
        first.push([s[0] + (dx / l) * d, s[1] + (dy / l) * d]);
      }
    }
    const g = this.place.gap ?? 46;
    // (Nor on or against a value box on the model - an extrude's distance beside its arrow, a face's thickness: 18 px
    // apart at least. 6 px apart, they read as one on the other.)
    const boxes = [...document.querySelectorAll<HTMLElement>(".dim-widget")].filter((b) => !this.box.contains(b)).map((b) => b.getBoundingClientRect()).filter((r) => r.width > 0);
    const M = 18;
    const clear = ([x, y]: [number, number]) => !boxes.some((r) => x + hw + M > r.left && x - hw - M < r.right && y + hh + M > r.top && y - hh - M < r.bottom);
    // Nor near the head of the pick's arrow, nor on its foot: the arrow is there to be dragged, and with the face
    // seen nearly straight on its head is right by the middle of the face - the card stood against it, and a finger
    // meant for the arrow landed on the card. (A finger's width clear of the head, all round.)
    const KEEP = isCoarse ? 58 : 46;
    const far = (pt: [number, number], [x, y]: [number, number], keep: number) => Math.hypot(Math.max(Math.abs(x - pt[0]) - hw, 0), Math.max(Math.abs(y - pt[1]) - hh, 0)) >= keep;
    const offArrow = (q: [number, number]) => !head || (far(head, q, KEEP) && far(s, q, 24));
    // Nor near where it was clicked: the next click there is on the model, not on a button.
    const p = this.press;
    const offPress = ([x, y]: [number, number]) => !p || Math.abs(p[0] - x) > hw + CLEAR_OF_PRESS || Math.abs(p[1] - y) > hh + CLEAR_OF_PRESS;
    // Each way out from the pick's middle (the way away from its arrow first, then below, above, left, right): as near
    // as it may stand, then further out that way only as far as it takes to be clear of the press. The way that has to
    // go least further wins - the side away from where it was clicked; the first of them when it is a tie.
    // (They jumped to a ring far out on every side when the near one was over the click.)
    const ways: { u: [number, number]; d0: number }[] = [
      ...first.map((q) => {
        const dx = q[0] - s[0], dy = q[1] - s[1];
        const l = Math.hypot(dx, dy) || 1;
        return { u: [dx / l, dy / l] as [number, number], d0: l };
      }),
      ...([[0, 1], [0, -1], [-1, 0], [1, 0]] as [number, number][]).map((u) => ({ u, d0: Math.abs(u[0]) * hw + Math.abs(u[1]) * hh + g })),
    ];
    let best: { q: [number, number]; more: number } | null = null;
    for (const { u, d0 } of ways)
      for (let more = 0; more < 900 && (!best || more < best.more); more += 6) {
        const q = clampToFree([s[0] + u[0] * (d0 + more), s[1] + u[1] * (d0 + more)], hw, hh);
        if (clear(q) && offPress(q) && offArrow(q)) {
          best = { q, more };
          break;
        }
      }
    const [x, y] = best?.q ?? clampToFree([s[0], s[1] + g + hh], hw, hh);
    if (this.grid.hidden) this.spot = [x - s[0], y - s[1]];
    put(x, y);
  }

  private readonly boxWatch = new MutationObserver((ms) => {
    const box = (n: Node) => n instanceof HTMLElement && n.classList.contains("dim-widget");
    if (!ms.some((m) => [...m.addedNodes].some(box) || [...m.removedNodes].some(box))) return;
    this.box.classList.toggle("has-value", !!this.box.querySelector(":scope > .dim-widget"));
    requestAnimationFrame(() => this.box.isConnected && this.layout());
  });

  dispose(): void {
    // (Its value box is the tool's: back on the model by itself, for the tool to keep or take away.)
    this.held?.dockIn(null);
    this.held = null;
    this.boxWatch.disconnect();
    this.view.frameHooks.delete(this.hook);
    window.removeEventListener("resize", this.refit);
    this.box.remove();
  }
}

/**
 * The quick buttons' own names, where the first word alone isn't the one wanted: an edge's Move/Rotate is Edge. (Only
 * on the round buttons - its line at the bottom, the menus and the button's tip keep the tool's whole name.)
 */
const QUICK_NAMES: Record<string, string> = { "Move/Rotate Edge": "Edge", Material: "Materials", "3D Sketch": "3D Sketch" };

/** A short name under the icon ("Move/Rotate Face" → "Move"). */
function shortName(label: string): string {
  const own = QUICK_NAMES[label];
  if (own) return own;
  const s = label.replace(/…$/, "").split(/[/ –]/)[0];
  return s.length > 14 ? s.slice(0, 13) + "…" : s;
}

/**
 * A name wider than its round button (Perpendicular; Construction on a phone, where the buttons are smaller) is
 * fitted to it: it ran out over the button's edge. Narrowed first, by up to 15% - its letters stay as tall, which
 * reads better than a smaller size - and made smaller only for what is still too wide. Only when they are drawn
 * again, not every frame.
 */
function fitNames(root: HTMLElement): void {
  for (const s of Array.from(root.querySelectorAll<HTMLElement>(".quick-action > span"))) {
    s.style.fontSize = "";
    s.style.transform = "";
    s.classList.remove("narrowed");
    const room = (s.parentElement?.clientWidth ?? 0) - 6;
    const wide = s.scrollWidth;
    if (room <= 0 || wide <= room) continue;
    const k = Math.max(0.85, room / wide);
    const size = Math.max(7, Math.floor((9 * room * 10) / (wide * k)) / 10);
    if (size < 9) s.style.fontSize = `${size}px`;
    s.classList.add("narrowed");
    s.style.transform = `scaleX(${k.toFixed(3)})`;
  }
}
