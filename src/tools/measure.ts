import type { PinDef, PinOf, Vec3 } from "../doc/types";
import type { Viewport } from "../view/viewport";
import { settings } from "../settings";
import { cross, dist, dot, len, sub } from "../geom";
import type { BodyMesh } from "../kernel/protocol";
import { icons } from "../ui/icons";
import { el } from "../ui/ui";
import { fmtLen, trim, UNIT_MM, UNIT_LABEL, units } from "../units";
import type { ToolPointer } from "../view/input";
import { hitToSel, sameSel, type AppContext, type Sel, type Tool } from "./tool";

export interface MeasureHost extends AppContext {
  readonly pins: PinDef[];
  setPins(p: PinDef[]): void;
  /** A pinned measurement shown lit on the model (null: none). */
  lightPin(i: number | null): void;
  /** The pinned measurement whose label is at that place on the page (null: none). */
  pinAt(clientX: number, clientY: number): number | null;
}

interface Row {
  name: string;
  value: string;
  at: Vec3;
  a?: Vec3;
  b?: Vec3;
  /** A line through these points instead (an angle's arc). */
  path?: Vec3[];
}

/** Where the Measure window was moved to (its top left corner, on the page): it opens there again. */
let placed: { x: number; y: number } | null = null;
/** Its two switches folded away (a phone's arrow beside the X): room for the values on a small screen. */
let folded = false;

/**
 * The highest a movable window may go: under the bar across the top of the page. Dragged up under the project's
 * name and File, Items, More, its top bar was behind them - every try to drag it back pressed one of those.
 */
export function topLimit(): number {
  const bar = document.getElementById("topbar")?.getBoundingClientRect();
  return bar && bar.height ? bar.bottom + 4 : 4;
}

/**
 * Measure: tap faces, edges or bodies; a window lists what can be measured
 * about them (and between two of them). Pin any value to keep it visible.
 *
 * The window is moved by its top bar and closed by its X. It stays short: the values of what is picked, and under
 * them the pinned ones in a list of their own that scrolls - many pins do not make the window any taller.
 */
export class MeasureTool implements Tool {
  readonly id = "measure";
  private items: Sel[] = [];
  private card: HTMLElement | null = null;
  private deltas = false;

  constructor(private app: MeasureHost) {
    // What is picked when Measure is opened is what it measures: picked first and Measure tapped after, it began
    // with nothing and asked for it all again. (Taken here: the tool being left lets its picks go as it closes.)
    this.items = app.selection.filter((s) => s.kind === "body" || s.kind === "face" || s.kind === "edge" || s.kind === "vertex");
  }

  enter(): void {
    this.app.ui.setTools([{ id: "exit", label: "Exit Measure", icon: "exit", shortcut: "Esc", run: () => this.app.setTool(null) }]);
    // The view tools stay, this one lit and pulsing (tap it again to close it).
    this.app.ui.setBottom(this.app.bottomTools());
    this.app.ui.setHint("Tap faces, edges or points to see their sizes. Double-tap for a whole body.");
    this.card = el("div", "measure-card");
    document.body.append(this.card);
    if (placed) this.moveTo(placed.x, placed.y);
    // (The page made smaller, the phone turned: back inside it.)
    window.addEventListener("resize", this.keepIn);
    if (this.items.length) this.app.setSelection(this.items);
    this.render();
  }

  private keepIn = (): void => {
    if (placed) this.moveTo(placed.x, placed.y);
  };

  /** The window with its top left corner there - as near as the page lets it be (it never leaves it). */
  private moveTo(x: number, y: number): void {
    const c = this.card;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const nx = Math.max(4, Math.min(window.innerWidth - r.width - 4, x));
    const ny = Math.max(topLimit(), Math.min(window.innerHeight - Math.min(r.height, 80) - 4, y));
    c.style.width = `${r.width}px`;
    c.style.left = `${nx}px`;
    c.style.top = `${ny}px`;
    c.style.right = "auto";
    c.style.bottom = "auto";
    placed = { x: nx, y: ny };
  }

  exit(): void {
    this.app.lightPin(null);
    window.removeEventListener("resize", this.keepIn);
    this.card?.remove();
    this.app.ui.setHint(null);
    this.app.setSelection([]);
    this.app.setHover(null);
  }

  /**
   * The pinned measurements as they were before each change made to them here, and those taken back: the list's own
   * undo and redo, which leave the model's steps alone.
   */
  private pinUndo: PinDef[][] = [];
  private pinRedo: PinDef[][] = [];
  /** About to change them (one pinned, one unpinned, all cleared). */
  private pinsChange(): void {
    this.pinUndo.push(this.app.pins);
    this.pinRedo.length = 0;
  }

  /** The rows of the pinned list, in the pins' order. */
  private pinRows: HTMLElement[] = [];
  /** The pin whose label on the model is pointed at (null: none). */
  private overPin: number | null = null;

  /** The pin whose label is under the pointer. */
  private pinUnder(p: ToolPointer): number | null {
    const r = this.app.view.canvas.getBoundingClientRect();
    return this.app.pinAt(p.x + r.left, p.y + r.top);
  }

  /**
   * A pin pointed at on the model: lit there, and its row lit in the list - brought into view where the list is long
   * and it was scrolled out of it. (The list lit the model's; the other way round there was nothing.)
   */
  private pointAtPin(i: number | null): void {
    if (i === this.overPin) return;
    this.overPin = i;
    this.pinRows.forEach((row, k) => row.classList.toggle("lit", k === i));
    this.app.lightPin(i);
    if (i !== null) this.pinRows[i]?.scrollIntoView({ block: "nearest" });
  }

  hover(p: ToolPointer | null): void {
    const pin = p ? this.pinUnder(p) : null;
    this.pointAtPin(pin);
    if (pin !== null) return void this.app.setHover(null);
    this.app.setHover(p ? hitToSel(this.app.view.pick(p.x, p.y, { edgeTolPx: p.tol, profiles: false, planes: false })) : null);
  }

  tap(p: ToolPointer, count: number): void {
    // A tap on a pin's label (a finger has no hover): it and its row lit; tapped again, let go.
    const pin = this.pinUnder(p);
    if (pin !== null) return this.pointAtPin(pin === this.overPin && p.type === "touch" ? null : pin);
    let s = hitToSel(this.app.view.pick(p.x, p.y, { edgeTolPx: p.tol, profiles: false, planes: false }));
    if (!s) {
      // Empty space: first clears, second leaves Measure.
      if (!this.items.length) return this.app.setTool(null);
      this.items = [];
    } else {
      if (count >= 2 && (s.kind === "face" || s.kind === "edge" || s.kind === "vertex")) s = { kind: "body", body: s.body };
      const i = this.items.findIndex((x) => sameSel(x, s!));
      // (Any number of them: faces add up to a total area, edges to a total length. Tapped again, one is let go.)
      if (i >= 0) this.items.splice(i, 1);
      else this.items = [...this.items, s];
    }
    this.app.setSelection(this.items);
    this.render();
  }

  key(e: KeyboardEvent): boolean {
    if (e.key === "Escape") {
      if (this.items.length) {
        this.items = [];
        this.app.setSelection([]);
        this.render();
      } else this.app.setTool(null);
      return true;
    }
    return false;
  }

  private render(): void {
    if (!this.card) return;
    // (Where its pinned list was scrolled to stays, as the rest is drawn again.)
    const scrolled = this.card.querySelector(".measure-pins")?.scrollTop ?? 0;
    this.card.innerHTML = "";
    // Its top bar: the window is moved by it; the X closes Measure.
    const bar = el("div", "measure-bar");
    bar.append(el("div", "panel-title", "Measure"));
    const close = el("button", "icon-btn");
    close.type = "button";
    close.title = "Close Measure";
    close.innerHTML = icons.close;
    close.addEventListener("pointerdown", (e) => e.stopPropagation());
    close.addEventListener("click", () => this.app.setTool(null));
    // (A phone: an arrow that folds the two switches away, and brings them back.)
    const fold = el("button", "icon-btn measure-fold");
    fold.type = "button";
    fold.title = folded ? "Show the options" : "Hide the options";
    fold.innerHTML = folded ? icons.foldDown : icons.foldUp;
    fold.addEventListener("pointerdown", (e) => e.stopPropagation());
    fold.addEventListener("click", () => ((folded = !folded), this.render()));
    bar.append(fold, close);
    this.card.classList.toggle("folded", folded);
    let grab: { id: number; dx: number; dy: number } | null = null;
    bar.addEventListener("pointerdown", (e) => {
      const r = this.card!.getBoundingClientRect();
      grab = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
      bar.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    bar.addEventListener("pointermove", (e) => {
      if (grab && e.pointerId === grab.id) this.moveTo(e.clientX - grab.dx, e.clientY - grab.dy);
    });
    const drop = (e: PointerEvent) => {
      if (grab && e.pointerId === grab.id) grab = null;
    };
    bar.addEventListener("pointerup", drop);
    bar.addEventListener("pointercancel", drop);
    this.card.append(bar);
    const rows = this.measurements();
    const head = el("label", "measure-toggle");
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = this.deltas;
    box.addEventListener("change", () => ((this.deltas = box.checked), this.render()));
    head.append(box, " Include X, Y, Z deltas");
    const show = el("label", "measure-toggle");
    const sbox = document.createElement("input");
    sbox.type = "checkbox";
    sbox.checked = settings.value.showPinned;
    sbox.addEventListener("change", () => settings.set("showPinned", sbox.checked));
    show.append(sbox, " Show pinned measurements");
    this.card.append(head, show);
    if (!rows.length) this.card.append(el("div", "measure-empty", this.items.length ? "Pick a second thing to measure to" : "Nothing selected"));
    for (const r of rows) {
      const row = el("div", "measure-row");
      row.append(el("div", "measure-value", r.value), el("div", "measure-name", r.name));
      const pin = el("button", "icon-btn", "📌");
      pin.title = "Pin to always show";
      // (With what it is of: it is measured again when the model changes.)
      const kind = baseName(r.name);
      const nth = rows.filter((x) => baseName(x.name) === kind).indexOf(r);
      const of = this.items.every((s) => s.kind === "body" || s.kind === "face" || s.kind === "edge" || s.kind === "vertex") ? (structuredClone(this.items) as PinOf[]).map((o) => marked(this.app.view, o)) : undefined;
      pin.addEventListener("click", () => (this.pinsChange(), this.app.addPin({ name: kind, ...(of ? { of, nth } : {}), text: r.value, at: r.at, a: r.a, b: r.b, ...(r.path ? { path: r.path } : {}) }), this.render()));
      row.append(pin);
      this.card.append(row);
    }
    // The pinned ones: a list of their own, a few lines tall, that scrolls - however many there are.
    const pins = this.app.pins;
    if (!pins.length) this.pinRows = [];
    // Its head: how many, and - for the pinned ones alone - back a step, forward a step, and all of them off.
    const phead = el("div", "measure-pins-head");
    phead.append(el("span", "", `Pinned (${pins.length})`));
    const tools = el("div", "measure-pins-tools");
    const step = (icon: string, title: string, from: PinDef[][], to: PinDef[][]) => {
      const b = el("button", "icon-btn");
      b.type = "button";
      b.title = title;
      b.innerHTML = icon;
      b.disabled = !from.length;
      b.addEventListener("click", () => {
        const back = from.pop();
        if (!back) return;
        to.push(this.app.pins);
        this.app.lightPin(null);
        this.app.setPins(back);
        this.render();
      });
      return b;
    };
    const clear = el("button", "text-btn", "Clear all");
    clear.disabled = !pins.length;
    clear.addEventListener("click", () => (this.pinsChange(), this.app.setPins([]), this.render()));
    tools.append(step(icons.undo, "Undo the last change to the pinned measurements", this.pinUndo, this.pinRedo), step(icons.redo, "Redo it", this.pinRedo, this.pinUndo), clear);
    phead.append(tools);
    // (All of them taken off: the head stays, for the way back.)
    if (!pins.length && (this.pinUndo.length || this.pinRedo.length)) this.card.append(phead);
    if (pins.length) {
      const list = el("div", "measure-pins");
      // Each by what it measures, numbered among its own kind: "Minimum distance (2)". Pointed at, it is lit on the
      // model - a list of bare numbers said nothing of which was which.
      const seen = new Map<string, number>();
      this.pinRows = [];
      pins.forEach((p, i) => {
        const row = el("div", "measure-pin");
        this.pinRows.push(row);
        if (i === this.overPin) row.classList.add("lit");
        const kind = p.name ?? "Measurement";
        const k = (seen.get(kind) ?? 0) + 1;
        seen.set(kind, k);
        const text = el("div", "");
        text.append(el("div", "measure-value", p.text), el("div", "measure-name", `${kind} (${k})`));
        row.append(text);
        row.addEventListener("pointerenter", () => (row.classList.add("lit"), this.app.lightPin(i)));
        row.addEventListener("pointerleave", () => (row.classList.remove("lit"), this.app.lightPin(null)));
        // (A finger has no hover: a tap on the row lights it, another lets it go.)
        row.addEventListener("click", (e) => {
          if ((e.target as HTMLElement).closest("button")) return;
          const on = !row.classList.contains("lit");
          list.querySelectorAll(".measure-pin.lit").forEach((x) => x.classList.remove("lit"));
          row.classList.toggle("lit", on);
          this.app.lightPin(on ? i : null);
        });
        const off = el("button", "icon-btn");
        off.type = "button";
        off.title = "Unpin";
        off.innerHTML = icons.close;
        off.addEventListener("click", () => (this.pinsChange(), this.app.lightPin(null), this.app.setPins(this.app.pins.filter((_, n) => n !== i)), this.render()));
        row.append(off);
        list.append(row);
      });
      this.card.append(phead, list);
      list.scrollTop = scrolled;
    }
    // (Drawn again taller or shorter: still inside the page.)
    if (placed) this.moveTo(placed.x, placed.y);
  }

  /** The model was made again (a step undone, a size changed): the values shown are the new ones. */
  refresh(): void {
    this.render();
  }

  private measurements(): Row[] {
    return measureRows(this.app.view, this.items, this.deltas);
  }
}

const baseName = (name: string) => name.split(" · ")[0];

/**
 * A pinned measurement as it is on the model now: measured again from what it was pinned on. Null where it carries
 * nothing to measure from (an older pin, an angle pinned in a sketch) or what it measured is not there any more.
 */
export function remeasured(view: Viewport, pin: PinDef): PinDef | null {
  if (!pin.of?.length || !pin.name) return null;
  const of = pin.of.map((o) => found(view, o));
  if (of.some((o) => !o)) return null;
  const rows = measureRows(view, of as Sel[], /^(Δ|Point)/.test(pin.name), true).filter((r) => baseName(r.name) === pin.name);
  const r = rows[pin.nth ?? 0];
  if (!r) return null;
  const { a: _a, b: _b, path: _p, ...rest } = pin;
  return { ...rest, of: of as PinOf[], text: r.value, at: r.at, ...(r.a && r.b ? { a: r.a, b: r.b } : {}), ...(r.path ? { path: r.path } : {}) };
}

/** How big a body is (the diagonal of its box): what "near" and "far" are measured against on it. */
const spans = new WeakMap<object, number>();
function span(b: BodyMesh): number {
  let d = spans.get(b);
  if (d === undefined) {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < b.positions.length; i++) {
      lo[i % 3] = Math.min(lo[i % 3], b.positions[i]);
      hi[i % 3] = Math.max(hi[i % 3], b.positions[i]);
    }
    d = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1;
    spans.set(b, d);
  }
  return d;
}

/** A thing picked, with what it looks like now (a face's or an edge's middle, direction and size) to find it by later. */
export function marked(view: Viewport, s: PinOf): PinOf {
  const b = view.body(s.body);
  const { at: _a, dir: _d, size: _s, ...bare } = s;
  if (s.kind === "face" && s.face !== undefined && b?.faces[s.face]) {
    const f = b.faces[s.face];
    return { ...bare, at: f.center, dir: f.normal, size: f.area };
  }
  if (s.kind === "edge" && s.edge !== undefined && b?.edges[s.edge]) {
    const e = b.edges[s.edge];
    return { ...bare, at: e.mid, dir: e.dir, size: e.length };
  }
  return bare;
}

/**
 * A thing a pin measures, as it is on the model now: the face or the edge of its body most like the one it was -
 * nearest, facing or running the same way, about as big - whatever number it has there now (null: nothing like it
 * is left). A step that moves a face makes that face anew, and the body's faces are numbered differently after it:
 * by number alone, a pin on two faces ended up measuring another face altogether.
 */
export function found(view: Viewport, o: PinOf): PinOf | null {
  const b = view.body(o.body);
  if (!b) return null;
  if (o.kind !== "face" && o.kind !== "edge") return o;
  // (A pin from before it kept these: by its number, and marked from here on.)
  if (!o.at || !o.dir || o.size === undefined) return marked(view, o);
  const L = span(b);
  const cost = (at: Vec3, dir: Vec3, size: number, same: boolean) => dist(at, o.at!) / L + (1 - (same ? dot(dir, o.dir!) : Math.abs(dot(dir, o.dir!)))) + (0.25 * Math.abs(size - o.size!)) / Math.max(size, o.size!, 1e-9);
  let best = { i: -1, c: Infinity };
  if (o.kind === "face")
    b.faces.forEach((f, i) => {
      const c = cost(f.center, f.normal, f.area, true);
      if (c < best.c) best = { i, c };
    });
  else
    b.edges.forEach((e, i) => {
      const c = cost(e.mid, e.dir, e.length, false);
      if (c < best.c) best = { i, c };
    });
  if (best.i < 0 || best.c > 1.2) return null;
  return marked(view, o.kind === "face" ? { ...o, face: best.i } : { ...o, edge: best.i });
}

/** What can be measured about the things picked (and between two of them). `strict`: nothing unless every one is there. */
export function measureRows(view: Viewport, items: Sel[], deltas: boolean, strict = false): Row[] {
  {
    const out: Row[] = [];
    const info = items.map((s) => describe(view, s, deltas)).filter((x): x is Described => !!x);
    if (strict && info.length !== items.length) return [];
    const mid = (p: Vec3, q: Vec3): Vec3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
    const middle = (ps: Vec3[]): Vec3 => [0, 1, 2].map((k) => ps.reduce((s, p) => s + p[k], 0) / ps.length) as Vec3;
    // The order: how far apart two things are at their nearest, then between their middles; then area; then the rest.
    // The angle of two straight things. Two edges that meet at a corner: the angle between them there, as it is
    // (a hexagon's is 120 degrees, not 60), said at that corner. Anything else: the angle their directions make.
    let angle: Row | null = null;
    if (info.length === 2 && info[0].dir && info[1].dir) {
      const [a, b] = info;
      const [ea, eb] = items.map((s) => (s.kind === "edge" ? view.body(s.body)?.edges[s.edge] : undefined));
      let corner: { at: Vec3; u: Vec3; v: Vec3 } | null = null;
      if (ea && eb) {
        const tol = 1e-6 * (1 + ea.length + eb.length);
        for (const [p, p2] of [[ea.start, ea.end], [ea.end, ea.start]] as [Vec3, Vec3][])
          for (const [q, q2] of [[eb.start, eb.end], [eb.end, eb.start]] as [Vec3, Vec3][]) if (!corner && dist(p, q) < tol) corner = { at: p, u: sub(p2, p), v: sub(q2, q) };
      }
      // Two edges that do not touch: where their lines cross, run on (the angle between the ways from there to each
      // edge) - or, where they never cross or only far off, at the end of the first nearest the second, with the
      // second's direction carried there.
      if (!corner && ea && eb) {
        const far = (e: typeof ea, x: Vec3): Vec3 => (dist(e.start, x) > dist(e.end, x) ? e.start : e.end);
        const [d1, d2, w] = [sub(ea.end, ea.start), sub(eb.end, eb.start), sub(ea.start, eb.start)];
        const [A, B, C, D, E] = [dot(d1, d1), dot(d1, d2), dot(d2, d2), dot(d1, w), dot(d2, w)];
        const den = A * C - B * B;
        const size = ea.length + eb.length;
        if (den > 1e-9 * A * C) {
          const [s, t] = [(B * E - C * D) / den, (A * E - B * D) / den];
          const p: Vec3 = [ea.start[0] + d1[0] * s, ea.start[1] + d1[1] * s, ea.start[2] + d1[2] * s];
          const q: Vec3 = [eb.start[0] + d2[0] * t, eb.start[1] + d2[1] * t, eb.start[2] + d2[2] * t];
          if (dist(p, q) < 1e-6 * (1 + size) && dist(p, a.anchor) < 4 * size && dist(p, b.anchor) < 4 * size) corner = { at: p, u: sub(far(ea, p), p), v: sub(far(eb, p), p) };
        }
        if (!corner && den > 1e-9 * A * C) {
          const at = dist(ea.start, b.anchor) <= dist(ea.end, b.anchor) ? ea.start : ea.end;
          const u = sub(far(ea, at), at);
          const k = (dot(u, d2) >= 0 ? 1 : -1) * (len(u) / (len(d2) || 1));
          corner = { at, u, v: [d2[0] * k, d2[1] * k, d2[2] * k] };
        }
      }
      // Two flat faces: seen along the line their planes meet in, they are two lines - the arc is between those, at
      // that line (on the edge they share, where they share one), from the way to one face round to the way to the
      // other. Planes that meet only far off: at the first face, the second's way carried there.
      const [fa, fb] = items.map((s) => (s.kind === "face" ? view.body(s.body)?.faces[s.face] : undefined));
      if (fa?.plane && fb?.plane) {
        const [n1, n2] = [fa.normal, fb.normal];
        const L = cross(n1, n2);
        const k = dot(n1, n2);
        if (len(L) > 1e-6) {
          const M = mid(fa.center, fb.center);
          const [g1, g2] = [dot(n1, sub(fa.center, M)), dot(n2, sub(fb.center, M))];
          const [p, q] = [(g1 - k * g2) / (1 - k * k), (g2 - k * g1) / (1 - k * k)];
          const X: Vec3 = [M[0] + p * n1[0] + q * n2[0], M[1] + p * n1[1] + q * n2[1], M[2] + p * n1[2] + q * n2[2]];
          const l = len(L);
          const across = (c: Vec3): Vec3 => {
            const w = sub(c, X);
            const t = dot(w, L) / (l * l);
            return [w[0] - L[0] * t, w[1] - L[1] * t, w[2] - L[2] * t];
          };
          const [u, v] = [across(fa.center), across(fb.center)];
          const size = Math.sqrt(fa.area) + Math.sqrt(fb.area);
          if (len(u) > 1e-9 && len(v) > 1e-9) {
            // (Out to most of the way to the nearer face's middle: an arc a third of that was a speck under its own label.)
            if (len(u) < 4 * size && len(v) < 4 * size) corner = { at: X, u: u.map((x) => x * 2.4) as Vec3, v: v.map((x) => x * 2.4) as Vec3 };
            else {
              const r = Math.sqrt(fa.area);
              corner = { at: fa.center, u: u.map((x) => (-x / len(u)) * r) as Vec3, v: v.map((x) => (-x / len(v)) * r) as Vec3 };
            }
          }
        }
      }
      const cos = corner ? dot(corner.u, corner.v) / (len(corner.u) * len(corner.v) || 1) : Math.abs(dot(a.dir!, b.dir!));
      const ang = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
      angle = { name: "Angle", value: `${trim(ang, 2)}°`, at: corner?.at ?? mid(a.anchor, b.anchor) };
      // At a corner: the arc from one edge round to the other, a third of the way along the shorter one, and the
      // angle said at the middle of it.
      const th = (ang * Math.PI) / 180;
      if (corner && th > 0.02 && th < Math.PI - 0.02) {
        const [lu, lv] = [len(corner.u), len(corner.v)];
        const r = Math.min(lu, lv) / 3;
        const path: Vec3[] = [];
        for (let k = 0; k <= 24; k++) {
          const t = k / 24;
          const [p, q] = [Math.sin((1 - t) * th) / Math.sin(th), Math.sin(t * th) / Math.sin(th)];
          path.push([0, 1, 2].map((i) => corner!.at[i] + r * ((p * corner!.u[i]) / lu + (q * corner!.v[i]) / lv)) as Vec3);
        }
        angle.path = path;
        angle.at = path[12];
      }
    }
    const edgePair = items.length === 2 && items.every((s) => s.kind === "edge");
    if (info.length === 2) {
      const [a, b] = info;
      const m = closestPair(a.points, b.points);
      // (Two points: one distance, not the same one twice under two names.)
      if (!items.every((s) => s.kind === "vertex")) out.push({ name: "Minimum distance", value: fmtLen(m.d), at: mid(m.p, m.q), a: m.p, b: m.q });
      out.push({ name: "Distance (centers)", value: fmtLen(dist(a.anchor, b.anchor)), at: mid(a.anchor, b.anchor), a: a.anchor, b: b.anchor });
      // (Two edges: their angle next - it is what two edges are picked for.)
      if (angle && edgePair) out.push(angle);
    }
    // Faces add up: one total, not a line for each. (One face alone: its own area, with what kind of face it is.)
    const faces = items.flatMap((s) => (s.kind === "face" ? [view.body(s.body)?.faces[s.face]] : [])).filter((f): f is NonNullable<typeof f> => !!f);
    if (faces.length > 1) out.push({ name: `Total surface area · ${faces.length} faces`, value: fmtArea(faces.reduce((s, f) => s + f.area, 0)), at: middle(faces.map((f) => f.center)) });
    // ...and so do edges.
    const edges = items.flatMap((s) => (s.kind === "edge" ? [view.body(s.body)?.edges[s.edge]] : [])).filter((e): e is NonNullable<typeof e> => !!e);
    if (edges.length > 1) out.push({ name: `Total length · ${edges.length} edges`, value: fmtLen(edges.reduce((s, e) => s + e.length, 0)), at: middle(edges.map((e) => e.mid)) });
    // Each thing's own sizes - with many picked, not its area or its length again (those are in the totals).
    const first = (d: Described) => d.rows.filter((r) => /^(Volume|Surface area)/.test(r.name));
    for (const d of info) if (faces.length <= 1) out.push(...first(d));
    for (const d of info) out.push(...d.rows.filter((r) => !/^(Volume|Surface area)/.test(r.name) && !(edges.length > 1 && /^Length/.test(r.name)) && !(info.length > 2 && /^(Diameter|Radius)/.test(r.name))));
    if (info.length === 2) {
      const [a, b] = info;
      if (deltas) {
        const d = sub(b.anchor, a.anchor);
        ["X", "Y", "Z"].forEach((n, i) => {
          const end = [...a.anchor] as Vec3;
          end[i] = b.anchor[i];
          out.push({ name: `Δ${n}`, value: fmtLen(Math.abs(d[i])), at: mid(a.anchor, end), a: a.anchor, b: end });
        });
      }
      if (angle && !edgePair) out.push(angle);
    }
    return out;
  }
}

function describe(view: Viewport, s: Sel, deltas: boolean): Described | null {
  {
    if (s.kind !== "face" && s.kind !== "edge" && s.kind !== "body" && s.kind !== "vertex") return null;
    const b = view.body(s.body);
    if (!b) return null;
    if (s.kind === "vertex") {
      const v = view.vertexOf(s.body, s.vertex);
      if (!v) return null;
      // (A point has no size of its own: it is picked to measure from. Its X, Y, Z are listed only with the X, Y, Z
      // deltas asked for.)
      const u = UNIT_MM[units()];
      return { rows: deltas ? [{ name: "Point (X, Y, Z)", value: v.map((c) => trim(c / u, 3)).join(", "), at: v }] : [], anchor: v, points: [v] };
    }
    if (s.kind === "face") {
      const f = b.faces[s.face];
      if (!f) return null;
      const pts = facePoints(b, s.face);
      const rows: Row[] = [{ name: `Surface area · ${niceType(f.type)}`, value: fmtArea(f.area), at: f.center }];
      // A round face (a shaft, a hole): its diameter, pinned as a line straight across it.
      if (f.round) {
        const r = f.round.r;
        const across = acrossCylinder(b, s.face, r, f.round.hole, f.center);
        rows.push({ name: f.round.hole ? "Diameter · hole" : "Diameter", value: `Ø ${fmtLen(2 * r)}`, at: across?.mid ?? f.center, ...(across ? { a: across.a, b: across.b } : {}) });
        rows.push({ name: "Radius", value: `R ${fmtLen(r)}`, at: across?.b ?? f.center, ...(across ? { a: across.mid, b: across.b } : {}) });
      }
      return { rows, anchor: f.center, points: pts, dir: f.plane ? f.normal : undefined };
    }
    if (s.kind === "edge") {
      const e = b.edges[s.edge];
      if (!e) return null;
      const pts = edgePoints(b, s.edge);
      const rows: Row[] = [{ name: `Length · ${niceType(e.type)}`, value: fmtLen(e.length), at: e.mid, ...(e.type === "LINE" ? { a: e.start, b: e.end } : {}) }];
      if (e.type === "CIRCLE" && pts.length >= 3) {
        const r = circumradius(pts[0], pts[Math.floor(pts.length / 3)], pts[Math.floor((2 * pts.length) / 3)]);
        if (r) rows.push({ name: "Diameter", value: fmtLen(2 * r), at: e.mid }, { name: "Radius", value: fmtLen(r), at: e.mid });
      }
      return { rows, anchor: e.mid, points: pts, dir: e.type === "LINE" ? e.dir : undefined };
    }
    const pts: Vec3[] = [];
    for (let i = 0; i < b.positions.length; i += 3) pts.push([b.positions[i], b.positions[i + 1], b.positions[i + 2]]);
    const min = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k])));
    const max = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])));
    const center: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const area = b.faces.reduce((s2, f) => s2 + f.area, 0);
    return {
      rows: [
        // (A whole body: how much of it there is, then its skin, then the box it fits in.)
        { name: "Volume", value: fmtVolume(volume(b)), at: center },
        { name: "Surface area", value: fmtArea(area), at: center },
        { name: "Size (X × Y × Z)", value: `${trim((max[0] - min[0]) / UNIT_MM[units()], 3)} × ${trim((max[1] - min[1]) / UNIT_MM[units()], 3)} × ${fmtLen(max[2] - min[2])}`, at: center },
      ],
      anchor: center,
      points: pts,
    };
  }
}

interface Described {
  rows: Row[];
  anchor: Vec3;
  points: Vec3[];
  dir?: Vec3;
}

function facePoints(b: BodyMesh, face: number): Vec3[] {
  const g = b.faceGroups.find((x) => x.face === face);
  if (!g) return [];
  const out: Vec3[] = [];
  for (let i = g.start; i < g.start + g.count; i++) {
    const v = b.indices[i] * 3;
    out.push([b.positions[v], b.positions[v + 1], b.positions[v + 2]]);
  }
  return out;
}

function edgePoints(b: BodyMesh, edge: number): Vec3[] {
  const g = b.edgeGroups.find((x) => x.edge === edge);
  if (!g) return [];
  const out: Vec3[] = [];
  for (let i = g.start; i < g.start + g.count; i++) out.push([b.edgePositions[i * 3], b.edgePositions[i * 3 + 1], b.edgePositions[i * 3 + 2]]);
  return out;
}

/**
 * A line straight across a round face, through its axis, level with the
 * middle of the face: its ends on the surface (null where the face's own
 * normals can't tell the axis).
 */
function acrossCylinder(b: BodyMesh, face: number, r: number, hole: boolean, center: Vec3): { a: Vec3; b: Vec3; mid: Vec3 } | null {
  const g = b.faceGroups.find((x) => x.face === face);
  if (!g || !g.count) return null;
  const at = (i: number): { p: Vec3; n: Vec3 } => {
    const v = b.indices[i] * 3;
    return { p: [b.positions[v], b.positions[v + 1], b.positions[v + 2]], n: [b.normals[v], b.normals[v + 1], b.normals[v + 2]] };
  };
  const first = at(g.start);
  // The surface's normals all stand square to the axis: two far apart give it.
  let axis: Vec3 | null = null;
  let best = 0.2;
  for (let i = g.start; i < g.start + g.count; i++) {
    const c = cross(first.n, at(i).n);
    const l = len(c);
    if (l > best) {
      best = l;
      axis = [c[0] / l, c[1] / l, c[2] / l];
    }
  }
  if (!axis) return null;
  // (A hole's surface faces its axis, a shaft's away from it.)
  const k = hole ? r : -r;
  const onAxis: Vec3 = [first.p[0] + first.n[0] * k, first.p[1] + first.n[1] * k, first.p[2] + first.n[2] * k];
  const t = dot(sub(center, onAxis), axis);
  const mid: Vec3 = [onAxis[0] + axis[0] * t, onAxis[1] + axis[1] * t, onAxis[2] + axis[2] * t];
  const side = dot(first.n, axis);
  const u0: Vec3 = [first.n[0] - axis[0] * side, first.n[1] - axis[1] * side, first.n[2] - axis[2] * side];
  const ul = len(u0);
  if (ul < 1e-9) return null;
  const u: Vec3 = [u0[0] / ul, u0[1] / ul, u0[2] / ul];
  return { a: [mid[0] - u[0] * r, mid[1] - u[1] * r, mid[2] - u[2] * r], b: [mid[0] + u[0] * r, mid[1] + u[1] * r, mid[2] + u[2] * r], mid };
}

function closestPair(a: Vec3[], b: Vec3[]): { d: number; p: Vec3; q: Vec3 } {
  let best = { d: Infinity, p: a[0], q: b[0] };
  const step = (n: number) => Math.max(1, Math.floor(n / 600));
  for (let i = 0; i < a.length; i += step(a.length)) {
    for (let j = 0; j < b.length; j += step(b.length)) {
      const d = dist(a[i], b[j]);
      if (d < best.d) best = { d, p: a[i], q: b[j] };
    }
  }
  return best;
}

function circumradius(a: Vec3, b: Vec3, c: Vec3): number | null {
  const ab = len(sub(b, a));
  const bc = len(sub(c, b));
  const ca = len(sub(a, c));
  const area2 = len(cross(sub(b, a), sub(c, a)));
  return area2 > 1e-12 ? (ab * bc * ca) / (2 * area2) : null;
}

/** Signed-tetrahedron volume of the (closed) mesh. */
function volume(b: BodyMesh): number {
  let v = 0;
  const p = b.positions;
  for (let i = 0; i < b.indices.length; i += 3) {
    const a = b.indices[i] * 3;
    const c = b.indices[i + 1] * 3;
    const d = b.indices[i + 2] * 3;
    v += (p[a] * (p[c + 1] * p[d + 2] - p[c + 2] * p[d + 1]) - p[a + 1] * (p[c] * p[d + 2] - p[c + 2] * p[d]) + p[a + 2] * (p[c] * p[d + 1] - p[c + 1] * p[d])) / 6;
  }
  return Math.abs(v);
}

function fmtArea(mm2: number): string {
  const k = UNIT_MM[units()];
  return `${trim(mm2 / (k * k), 3)} ${UNIT_LABEL[units()]}²`;
}

function fmtVolume(mm3: number): string {
  const k = UNIT_MM[units()];
  return `${trim(mm3 / (k * k * k), 3)} ${UNIT_LABEL[units()]}³`;
}

function niceType(t: string): string {
  return t.toLowerCase().replace(/_/g, " ").replace("bspline", "free-form").replace("cylindre", "cylinder");
}
