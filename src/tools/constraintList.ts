// The constraints of what is picked in a sketch, as a list: each named, with what it ties the pick to, a size that
// can be typed over, and a bin of its own - and one button that takes them all off.
//
// It is a window of its own, not a dialog over the drawing: moved by its top bar, closed by its X, and the sketch
// goes on being worked in beside it - it lists the constraints of whatever is picked at the time.
//
// Before, the card of a pick
// had the constraints that could be added or taken off as chips, and one button that removed every constraint on
// it at once - to take off one dimension, its small mark had to be found and tapped on the drawing.

import { icons } from "../ui/icons";
import { numpadInput } from "../ui/numpad";
import { el } from "../ui/ui";
import { topLimit } from "./measure";

export interface ConstraintRow {
  id: string;
  glyph: string;
  /** "Horizontal", "Length", "Coincident". */
  name: string;
  /** What else it involves: "with a circle", "locked". */
  note: string;
  /** A size that can be typed: as shown, and its unit. */
  value?: { text: string; unit: string };
}

export interface ConstraintListHost {
  title: string;
  rows(): ConstraintRow[];
  /** A size typed for one: true if it was taken. */
  setValue(id: string, text: string): boolean;
  remove(id: string): void;
  removeAll(): void;
  /** One pointed at in the list (null: none): lit on the drawing. */
  point(id: string | null): void;
  /** Its window was closed. */
  closed?(): void;
}

/** Where the window was moved to (its top left corner, on the page): it opens there again. */
let placed: { x: number; y: number } | null = null;

/** The list, open until closed by its X. */
export function showConstraintList(host: ConstraintListHost): { refresh(): void; close(): void } {
  const box = el("div", "dialog constraint-list floating");
  const head = el("div", "library-head");
  const title = el("div", "panel-title", host.title);
  const closeBtn = el("button", "icon-btn library-close");
  closeBtn.type = "button";
  closeBtn.title = "Close";
  closeBtn.innerHTML = icons.close;
  head.append(title, closeBtn);
  const list = el("div", "constraint-rows");
  const all = el("button", "text-btn danger");
  all.type = "button";
  box.append(head, list, all);

  /** The window with its top left corner there - as near as the page lets it be (it never leaves it). */
  const moveTo = (x: number, y: number) => {
    const r = box.getBoundingClientRect();
    const nx = Math.max(4, Math.min(window.innerWidth - r.width - 4, x));
    const ny = Math.max(topLimit(), Math.min(window.innerHeight - Math.min(r.height, 80) - 4, y));
    box.style.left = `${nx}px`;
    box.style.top = `${ny}px`;
    box.style.right = "auto";
    box.style.bottom = "auto";
    placed = { x: nx, y: ny };
  };
  const keepIn = () => placed && moveTo(placed.x, placed.y);
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    host.point(null);
    box.remove();
    window.removeEventListener("resize", keepIn);
    host.closed?.();
  };
  // Moved by its top bar.
  let grab: { id: number; dx: number; dy: number } | null = null;
  head.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("button")) return;
    const r = box.getBoundingClientRect();
    grab = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
    head.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  head.addEventListener("pointermove", (e) => {
    if (grab && e.pointerId === grab.id) moveTo(e.clientX - grab.dx, e.clientY - grab.dy);
  });
  const drop = (e: PointerEvent) => {
    if (grab && e.pointerId === grab.id) grab = null;
  };
  head.addEventListener("pointerup", drop);
  head.addEventListener("pointercancel", drop);
  const draw = () => {
    const rows = host.rows();
    title.textContent = rows.length ? `${host.title} (${rows.length})` : host.title;
    all.style.display = rows.length ? "" : "none";
    all.textContent = rows.length > 1 ? `Delete all ${rows.length}` : "Delete it";
    // (Nothing picked, or nothing on it: the window stays, and says so.)
    if (!rows.length) return list.replaceChildren(el("div", "dialog-note", "Nothing picked has a constraint. Tap a line or a shape to list its constraints here."));
    list.replaceChildren(
      ...rows.map((r) => {
        const row = el("div", "constraint-row");
        const text = el("div", "constraint-what");
        text.append(el("b", "", r.name), el("span", "", r.note));
        row.append(el("span", "constraint-glyph", r.glyph), text);
        if (r.value) {
          const field = el("label", "constraint-value");
          const input = document.createElement("input");
          input.inputMode = "decimal";
          input.spellcheck = false;
          input.value = r.value.text;
          input.title = "Type a size (or a formula with variables), then Enter";
          numpadInput(input);
          const take = () => {
            if (input.value.trim() === r.value!.text) return;
            if (host.setValue(r.id, input.value)) draw();
            else input.classList.add("invalid");
          };
          input.addEventListener("input", () => input.classList.remove("invalid"));
          input.addEventListener("keydown", (e) => {
            e.stopPropagation();
            if (e.key === "Enter") (e.preventDefault(), take());
            if (e.key === "Escape") ((input.value = r.value!.text), input.blur());
          });
          input.addEventListener("change", take);
          field.append(input, el("span", "", r.value.unit));
          row.append(field);
        }
        const bin = el("button", "icon-btn");
        bin.type = "button";
        bin.title = `Delete this ${r.name.toLowerCase()}`;
        bin.innerHTML = icons.trash;
        bin.addEventListener("click", () => (host.remove(r.id), draw()));
        row.append(bin);
        row.addEventListener("pointerenter", () => host.point(r.id));
        row.addEventListener("pointerleave", () => host.point(null));
        return row;
      }),
    );
  };
  all.addEventListener("click", () => (host.removeAll(), draw()));
  closeBtn.addEventListener("click", close);
  window.addEventListener("resize", keepIn);
  document.body.append(box);
  draw();
  if (placed) moveTo(placed.x, placed.y);
  return {
    // (Not while one of its sizes is being typed: drawn again, the box being typed into would be gone.)
    refresh: () => {
      if (!open || (document.activeElement instanceof HTMLInputElement && box.contains(document.activeElement))) return;
      draw();
      keepIn();
    },
    close,
  };
}
