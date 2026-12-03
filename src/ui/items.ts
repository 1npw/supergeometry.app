// Items panel: every body, sketch, plane, axis and image, with visibility
// toggles - plus folders (at the bottom) to group any of them.

import { appearanceRow, dragHandle, moveItem, orderedBodies, bodySteps, shiftBody } from "../inpw/pro/explorer";
import { getLayout } from "../inpw/pro/layout";
import type { DocStore } from "../doc/store";
import type { Feature, ItemFolder } from "../doc/types";
import type { RegenResult } from "../kernel/protocol";
import { icons, type IconName } from "./icons";
import { el, twoTap } from "./ui";

export interface ItemsHandlers {
  selectBody(id: string): void;
  selectBodies?(ids: string[]): void;
  appearance?(id: string, anchor: HTMLElement): void;
  editSketch(id: string): void;
  editStep?(id: string): void;
  selectPlane(id: string): void;
  selectImage(id: string): void;
  deleteBody(id: string): void;
  deleteFeature(id: string): void;
  /** Rename a body (custom name) or a feature (its history name). */
  rename(id: string, current: string, isBody: boolean): void;
  /** Ask for a name (folders). */
  askName(title: string, current: string): Promise<string | null>;
  isolated(): string[] | null;
  /** Nothing selected any more (the selected items went into a folder). */
  deselect(): void;
}

interface Row {
  id: string;
  name: string;
  icon: IconName;
  open(): void;
  remove(): void;
  extra?: string;
  isBody?: boolean;
}

export class ItemsPanel {
  private el = document.getElementById("items")!;
  private list = document.getElementById("items-list")!;
  /** Rows ticked for grouping (Ctrl/Shift+click, or the checkboxes in Select mode). */
  private checked = new Set<string>();
  private picking = false;
  /** Move pressed: the folders get ticks - the one ticked takes the ticked items. */
  private moving = false;
  private collapsed = new Set<string>();
  // Original retains its native expanded defaults; Inpw opts into expansion.
  private proExpanded = new Set<string>();
  private isCollapsed(key: string): boolean {
    return getLayout() === "pro" ? !this.proExpanded.has(key) : this.collapsed.has(key);
  }
  private expand(key: string): void {
    if (getLayout() === "pro") this.proExpanded.add(key);
    else this.collapsed.delete(key);
  }
  private toggleSection(key: string): void {
    if (this.isCollapsed(key)) this.expand(key);
    else if (getLayout() === "pro") this.proExpanded.delete(key);
    else this.collapsed.add(key);
  }
  resetProSections(): void {
    this.proExpanded.clear();
    if (getLayout() === "pro") this.render(this.last);
  }
  private last: RegenResult | null = null;

  constructor(
    private store: DocStore,
    private h: ItemsHandlers,
  ) {
    document.getElementById("items-btn")!.addEventListener("click", () => this.toggle());
    document.getElementById("items-close")!.innerHTML = icons.close;
    document.getElementById("items-close")!.addEventListener("click", () => this.toggle(false));
    window.addEventListener("inpw-layout", () => this.render(this.last));
    const pick = document.getElementById("items-pick")!;
    pick.addEventListener("click", () => {
      // Ticks made with Ctrl/Shift+click (Select off): Select clears them.
      if (!this.picking && this.checked.size) {
        this.checked.clear();
        this.render(this.last);
        return;
      }
      this.picking = !this.picking;
      if (!this.picking) this.checked.clear();
      // What is selected (its rows lit) starts ticked: a lit row and a ticked one look the same.
      else for (const id of this.selectedIds) if (this.list.querySelector(`li[data-id="${CSS.escape(id)}"]`)) this.checked.add(id);
      pick.classList.toggle("on", this.picking);
      this.render(this.last);
    });
  }

  toggle(open?: boolean): void {
    const on = this.el.classList.toggle("open", open);
    // Phones and narrow tablets (an iPad mini upright): one panel at a time (Items or History).
    if (on && window.innerWidth < 760) {
      document.getElementById("history")?.classList.remove("open");
      document.body.classList.remove("history-open");
    }
    // The tool column steps aside while Items is open.
    document.body.classList.toggle("items-open", on);
    // The value panel and tool column re-fit around it.
    window.dispatchEvent(new Event("resize"));
  }

  private get folders(): ItemFolder[] {
    return this.store.doc.folders ?? [];
  }

  private shown = "";

  render(result: RegenResult | null): void {
    this.last = result;
    // Nothing that the list shows changed: keep the rows (rebuilding them under a
    // click that's in progress would swallow that click).
    const d = this.store.doc;
    const sig = JSON.stringify([
      getLayout(), d.colors, d.opacity, d.materials, d.customMaterials, d.inpwBodyOrder,
      d.hidden, d.names, d.folders, this.h.isolated(), [...this.checked], this.picking, this.moving, [...this.collapsed], [...this.proExpanded], [...this.selectedIds], this.used,
      result?.bodies.map((b) => [b.id, b.name]),
      getLayout() === "pro" ? d.features : d.features.filter((f) => ["sketch", "plane", "axis", "image"].includes(f.type)).map((f) => [f.id, f.name, f.type]),
    ]);
    if (sig === this.shown) return;
    this.shown = sig;
    this.list.innerHTML = "";
    const hidden = new Set(this.store.doc.hidden);
    const iso = this.h.isolated();
    const inFolder = new Set(this.folders.flatMap((f) => f.items));
    const section = (title: string) => this.list.append(el("li", "items-heading", title));

    // Everything there is, by kind.
    const pro = getLayout() === "pro";
    const bodies = pro ? orderedBodies(result?.bodies ?? [], d.inpwBodyOrder) : result?.bodies ?? [];
    if (pro) {
      const bar = el("li", "inpw-explorer-actions");
      const add = el("button", "text-btn small", "+ Group");
      add.addEventListener("click", async () => {
        const doc = this.store.doc;
        const name = await this.h.askName("New group", `Group ${this.folders.length + 1}`);
        if (!name || this.store.doc !== doc) return;
        this.store.commit(d => { d.folders = [...(d.folders ?? []), { id: `folder-${crypto.randomUUID()}`, name, items: [] }]; });
      });
      bar.append(add); this.list.append(bar);
    }
    const names = this.store.doc.names ?? {};
    const feats = this.store.doc.features;
    const of = <T extends Feature["type"]>(t: T) => feats.filter((f) => f.type === t);
    const rows: Record<string, Row[]> = {
      Bodies: bodies.map((b) => ({ id: b.id, name: names[b.id] ?? b.name, icon: "body" as IconName, open: () => this.h.selectBody(b.id), remove: () => this.h.deleteBody(b.id), extra: iso && !iso.includes(b.id) ? " isolated-out" : "", isBody: true })),
      // Greyed while something else is isolated (they're hidden until Isolate is off).
      Sketches: of("sketch").map((s) => ({ id: s.id, name: s.name, icon: "sketch" as IconName, open: () => this.h.editSketch(s.id), remove: () => this.h.deleteFeature(s.id), extra: iso && !iso.includes(s.id) ? " isolated-out" : "" })),
      "Planes & axes": [...of("plane"), ...of("axis")].map((c) => ({ id: c.id, name: c.name, icon: (c.type === "plane" ? PLANE_ICON[(c as { kind?: string }).kind ?? "offset"] ?? "plane" : AXIS_ICON[(c as { kind?: string }).kind ?? ""] ?? "axis") as IconName, open: () => this.h.selectPlane(c.id), remove: () => this.h.deleteFeature(c.id), extra: iso && !iso.includes(c.id) ? " isolated-out" : "" })),
      Images: of("image").map((i) => ({ id: i.id, name: i.name, icon: "image" as IconName, open: () => this.h.selectImage(i.id), remove: () => this.h.deleteFeature(i.id) })),
    };
    const byId = new Map(Object.values(rows).flat().map((r) => [r.id, r]));

    // Each kind folds away under its heading (a long list of sketches and
    // planes buried the bodies).
    const category = (title: string, count: number) => {
      const key = `cat:${title}`;
      const li = el("li", "items-heading items-category");
      const b = el("button", "items-category-btn", `${this.isCollapsed(key) ? "▸" : "▾"} ${title} (${count})`);
      b.title = this.isCollapsed(key) ? "Show" : "Fold away";
      b.addEventListener("click", () => {
        this.toggleSection(key);
        this.render(this.last);
      });
      li.append(b);
      if (pro && title === "Bodies") li.dataset.inpwDrop = "root";
      this.list.append(li);
      return !this.isCollapsed(key);
    };
    const drawCategory = (title: string, list: Row[]) => {
      const loose = list.filter((r) => !inFolder.has(r.id));
      if (title !== "Bodies" && !loose.length) return;
      if (!category(title, loose.length)) return;
      if (!loose.length) this.list.append(el("li", "items-empty", bodies.length ? "All in folders" : "No bodies yet"));
      for (const r of loose) this.row(r, hidden, 0);
    };
    for (const [title, list] of Object.entries(rows)) if (!pro || title !== "Sketches") drawCategory(title, list);

    // Folders last, each with its subfolders and then what it holds.
    const ids = new Set(this.folders.map((f) => f.id));
    const top = this.folders.filter((f) => !f.parent || !ids.has(f.parent));
    const subs = (f: ItemFolder) => this.folders.filter((x) => x.parent === f.id && x.id !== f.id);
    const rowsOf = (f: ItemFolder) => f.items.map((id) => byId.get(id)).filter((r): r is Row => !!r);
    const allRows = (f: ItemFolder, seen = new Set<string>()): Row[] => {
      if (seen.has(f.id)) return [];
      seen.add(f.id);
      return [...rowsOf(f), ...subs(f).flatMap((s) => allRows(s, seen))];
    };
    const drawFolder = (f: ItemFolder, depth: number, seen: Set<string>) => {
      if (seen.has(f.id)) return;
      seen.add(f.id);
      this.folderRow(f, allRows(f), hidden, depth);
      if (this.isCollapsed(f.id)) return;
      for (const s of subs(f)) drawFolder(s, depth + 1, seen);
      for (const r of rowsOf(f)) this.row(r, hidden, depth + 1);
    };
    let showFolders = true;
    if (top.length) {
      if (pro) showFolders = category("Folders", top.length);
      else section(`Folders (${top.length})`);
      if (pro) (this.list.lastElementChild as HTMLElement).dataset.inpwDrop = "root";
    }
    const drawn = new Set<string>();
    if (showFolders) for (const f of top) drawFolder(f, 0, drawn);
    if (pro) drawCategory("Sketches", rows.Sketches);

    // Grouping bar: for the ticked items - or, nothing ticked, for two or more selected ones (rows lit by plain
    // clicks look the same as ticked ones, and offered nothing). Once used, not again for the same selection.
    const lit = !this.checked.size && !this.picking ? [...this.selectedIds].filter((id) => byId.has(id)) : [];
    this.selKey = lit.join("|");
    const group = this.checked.size ? [...this.checked] : lit.length >= 2 && this.selKey !== this.used ? lit : [];
    this.grouped = group;
    if (!group.length) this.moving = false;
    if (group.length) {
      const bar = el("li", "items-groupbar");
      // All ticked items in the same folder: the new folder goes inside it.
      const homes = new Set(group.map((id) => this.folders.find((f) => f.items.includes(id))?.id ?? ""));
      const parent = homes.size === 1 ? [...homes][0] || undefined : undefined;
      const make = el("button", "text-btn primary", `${parent ? "New subfolder" : "New folder"} (${group.length})`);
      make.addEventListener("click", () => void this.makeFolder(parent));
      // (No Clear: Select at the top again clears the ticks.)
      bar.append(make);
      // Ticked items that are in a folder: Remove takes them out - one level up
      // (into the folder around a subfolder), or back among the loose ones.
      const filed = group.filter((id) => inFolder.has(id));
      if (filed.length) {
        const remove = el("button", "text-btn", `Remove (${filed.length})`);
        remove.title = "Take the ticked items out of their folders";
        remove.addEventListener("click", () => {
          this.spent();
          this.store.commit((d) => {
            const fs = d.folders ?? [];
            const up = new Map<string, string[]>();
            for (const f of fs) {
              const out = f.items.filter((x) => filed.includes(x));
              if (out.length && f.parent && fs.some((p) => p.id === f.parent)) up.set(f.parent, [...(up.get(f.parent) ?? []), ...out]);
            }
            d.folders = fs.map((f) => ({ ...f, items: [...f.items.filter((x) => !filed.includes(x)), ...(up.get(f.id) ?? [])] }));
          });
        });
        bar.append(remove);
      }
      // Move: then tick the folder (or subfolder) they go into.
      if (this.folders.length) {
        const move = el("button", `text-btn${this.moving ? " primary" : ""}`, this.moving ? "Cancel move" : `Move (${group.length})`);
        move.title = "Move the ticked items into another folder";
        move.addEventListener("click", () => ((this.moving = !this.moving), this.render(this.last)));
        bar.append(move);
        if (this.moving) bar.append(el("span", "items-groupbar-hint", "Tick the folder to move them into."));
      }
      this.list.append(bar);
    } else if (this.picking) {
      this.list.append(el("li", "items-empty", "Tick items, then make a folder of them."));
    }
  }

  private row(r: Row, hidden: Set<string>, depth: number): void {
    const li = el("li", `items-row${hidden.has(r.id) ? " hidden-item" : ""}${r.extra ?? ""}${this.checked.has(r.id) ? " checked" : ""}${depth ? " in-folder" : ""}`);
    // Deeper in subfolders: a step further in each level.
    if (depth > 1) li.style.paddingLeft = `${18 * depth}px`;
    if (this.picking) {
      const box = document.createElement("input");
      box.type = "checkbox";
      box.className = "items-check";
      box.checked = this.checked.has(r.id);
      box.addEventListener("change", () => this.check(r.id, box.checked));
      li.append(box);
    }
    const eye = el("button", "icon-btn");
    eye.title = hidden.has(r.id) ? "Show" : "Hide";
    eye.innerHTML = icons[hidden.has(r.id) ? "eyeOff" : "eye"];
    eye.addEventListener("click", (e) => {
      e.stopPropagation();
      this.store.commit((d) => (d.hidden = hidden.has(r.id) ? d.hidden.filter((x) => x !== r.id) : [...d.hidden, r.id]));
    });
    const label = el("button", "items-name");
    label.innerHTML = icons[r.icon];
    label.append(r.name);
    // Ctrl/Cmd/Shift+click ticks the row for grouping; a plain click opens it.
    label.addEventListener("click", (e) => (e.ctrlKey || e.metaKey || e.shiftKey || this.picking ? this.check(r.id, !this.checked.has(r.id)) : r.open()));
    const ren = el("button", "icon-btn");
    ren.title = "Rename";
    ren.innerHTML = icons.rename;
    ren.addEventListener("click", (e) => (e.stopPropagation(), this.h.rename(r.id, r.name, !!r.isBody)));
    const del = el("button", "icon-btn");
    del.title = "Delete";
    del.innerHTML = icons.trash;
    twoTap(del, `items:${r.id}`, () => r.remove());
    li.append(eye, label, ren, del);
    li.dataset.id = r.id;
    li.classList.toggle("selected", this.selectedIds.has(r.id));
    li.classList.toggle("flash", this.revealed.has(r.id));
    if (getLayout() === "pro" && r.isBody) {
      li.dataset.inpwDrop = "body";
      li.prepend(dragHandle(r.id, this.list, (target, id) => this.store.commit(d => moveItem(d, id, target, this.last?.bodies.map(b => b.id) ?? []))));
    }
    this.list.append(li);
    if (getLayout() === "pro" && r.isBody) {
      const appearance = appearanceRow(this.store.doc, r.id, depth, anchor => this.h.appearance?.(r.id, anchor));

      this.list.append(appearance);
      const controls = el("li", "inpw-explorer-detail");
      controls.style.paddingLeft = `${26 + depth * 18}px`;
      const key = `body-details:${r.id}`;
      const toggle = el("button", "text-btn small", `${this.isCollapsed(key) ? "▸" : "▾"} Features`);
      toggle.addEventListener("click", () => { this.toggleSection(key); this.render(this.last); });
      controls.append(toggle);
      for (const [delta, label] of [[-1,"↑"],[1,"↓"]] as const) {
        const b = el("button", "text-btn small", label); b.title = delta < 0 ? "Move body up" : "Move body down";
        b.addEventListener("click", () => this.store.commit(d => shiftBody(d,r.id,delta,this.last?.bodies.map(b => b.id) ?? [])));
        controls.append(b);
      }
      this.list.append(controls);
      if (!this.isCollapsed(key)) for (const {feature, sketches} of bodySteps(this.store.doc.features,r.id)) {
        const line = el("li", "inpw-explorer-detail"); line.style.paddingLeft = `${36 + depth * 18}px`;
        const params = Object.entries(feature).filter(([k,v]) => ["distance","radius","angle","thickness","diameter","depth","factor"].includes(k) && typeof v === "number").map(([k,v]) => `${k}: ${v}`).join(" · ");
        const b = el("button", "inpw-feature-link", `${feature.name}${params ? " · " + params : ""}`);
        b.addEventListener("click", () => this.h.editStep?.(feature.id)); line.append(b); this.list.append(line);
        for (const sketch of sketches) {
          const row = el("li", "inpw-explorer-detail"); row.style.paddingLeft = `${48 + depth * 18}px`;
          const link = el("button", "inpw-feature-link", `↳ ${sketch.name}`); link.addEventListener("click", () => this.h.editSketch(sketch.id)); row.append(link); this.list.append(row);
        }
      }
    }
  }

  /**
   * Reveal in Items: the panel opens, the folders and headings holding the
   * rows unfold, and the first is scrolled to. The rows pulse until the
   * next thing done (a tap anywhere, a key).
   */
  private revealed = new Set<string>();
  private unreveal: (() => void) | null = null;
  reveal(ids: string[]): void {
    this.toggle(true);
    const want = new Set(ids);
    this.unreveal?.();
    this.revealed = want;
    const stop = () => {
      this.unreveal = null;
      this.revealed = new Set();
      removeEventListener("pointerdown", stop, true);
      removeEventListener("keydown", stop, true);
      for (const li of this.list.querySelectorAll<HTMLElement>("li.flash")) li.classList.remove("flash");
    };
    this.unreveal = stop;
    // (After the tap that asked for it has ended.)
    setTimeout(() => {
      if (this.unreveal !== stop) return;
      addEventListener("pointerdown", stop, true);
      addEventListener("keydown", stop, true);
    });
    const byId = new Map(this.folders.map((f) => [f.id, f]));
    for (const f of this.folders)
      if (f.items.some((i) => want.has(i))) for (let g: ItemFolder | undefined = f; g; g = g.parent ? byId.get(g.parent) : undefined) this.expand(g.id);
    this.render(this.last);
    const find = () => [...this.list.querySelectorAll<HTMLElement>("li[data-id]")].find((li) => want.has(li.dataset.id!));
    let li = find();
    if (!li) {
      // Under a heading folded away: the headings open.
      for (const title of ["Bodies", "Sketches", "Planes & axes", "Images", "Folders"]) this.expand(`cat:${title}`);
      this.render(this.last);
      li = find();
    }
    for (const r of this.list.querySelectorAll<HTMLElement>("li[data-id]")) r.classList.toggle("flash", want.has(r.dataset.id!));
    li?.scrollIntoView({ block: "center" });
  }

  /** The items the grouping bar is for (ticked, or selected), and the selection it was last used on. */
  private grouped: string[] = [];
  private selKey = "";
  private used = "";
  private spent(): void {
    // Made of the selection, not of ticks: those items are let go (each click in the list adds to the selection,
    // and the next folder would have taken these along).
    const lit = !this.checked.size;
    this.checked.clear();
    this.used = this.selKey;
    if (lit) this.h.deselect();
  }

  /** What's selected in the view (a body double-clicked, a plane…): its row lights up. */
  private selectedIds = new Set<string>();
  markSelected(ids: string[]): void {
    const next = new Set(ids);
    if (next.size === this.selectedIds.size && ids.every((id) => this.selectedIds.has(id))) return;
    this.selectedIds = next;
    if (getLayout() === "pro") {
      const bodyIds = new Set(this.last?.bodies.map(b => b.id) ?? []);
      const selectedBodies = [...next].filter(id => bodyIds.has(id));
      if (selectedBodies.length) {
        this.expand("cat:Bodies");
        const folders = new Map(this.folders.map(f => [f.id, f]));
        for (const f of this.folders) {
          if (!f.items.some(id => selectedBodies.includes(id))) continue;
          this.expand("cat:Folders");
          const seen = new Set<string>();
          for (let g: ItemFolder | undefined = f; g && !seen.has(g.id); g = g.parent ? folders.get(g.parent) : undefined) {
            seen.add(g.id);
            this.expand(g.id);
          }
        }
      }
      this.render(this.last);
      const first = [...this.list.querySelectorAll<HTMLElement>("li[data-id]")].find(li => next.has(li.dataset.id!));
      if (first && this.list.getClientRects().length) first.scrollIntoView({ block: "nearest", inline: "nearest" });
      return;
    }
    let first: HTMLElement | null = null;
    for (const li of this.list.querySelectorAll<HTMLElement>("li[data-id]")) {
      const on = next.has(li.dataset.id!);
      li.classList.toggle("selected", on);
      if (on && !first) first = li;
    }
    // Scrolled out of sight in a long list: brought into view.
    if (first && !this.el.hidden) first.scrollIntoView({ block: "nearest" });
    // Two or more selected, or no longer: the grouping bar comes or goes.
    if (!this.checked.size && (next.size >= 2 || this.grouped.length)) this.render(this.last);
  }

  /** A folder's row; `items` is everything in it, its subfolders' too. */
  private folderRow(f: ItemFolder, items: Row[], hidden: Set<string>, depth = 0): void {
    const li = el("li", `items-row folder-row${depth ? " in-folder" : ""}${this.moving ? " move-target" : ""}`);
    if (depth > 1) li.style.paddingLeft = `${18 * depth}px`;
    // Moving: tick this folder to put the ticked items in it.
    if (this.moving) {
      const box = document.createElement("input");
      box.type = "checkbox";
      box.className = "items-check";
      box.title = `Move into ${f.name}`;
      box.addEventListener("change", () => this.moveInto(f.id));
      li.append(box);
    }
    const allHidden = items.length > 0 && items.every((r) => hidden.has(r.id));
    const eye = el("button", "icon-btn");
    eye.title = allHidden ? "Show all in folder" : "Hide all in folder";
    eye.innerHTML = icons[allHidden ? "eyeOff" : "eye"];
    eye.addEventListener("click", () =>
      this.store.commit((d) => {
        const ids = new Set(items.map((r) => r.id));
        d.hidden = allHidden ? d.hidden.filter((x) => !ids.has(x)) : [...new Set([...d.hidden, ...ids])];
      }),
    );
    const label = el("button", "items-name");
    label.innerHTML = icons.folder;
    label.append(f.name, el("span", "items-count", ` ${items.length}`), el("span", "items-caret", this.isCollapsed(f.id) ? " ▸" : " ▾"));
    label.title = "Show / hide its contents";
    label.addEventListener("click", () => {
      this.toggleSection(f.id);
      this.render(this.last);
    });
    const ren = el("button", "icon-btn");
    ren.title = "Rename folder";
    ren.innerHTML = icons.rename;
    ren.addEventListener("click", async () => {
      const name = await this.h.askName("Rename folder", f.name);
      if (name) this.store.commit((d) => (d.folders = (d.folders ?? []).map((x) => (x.id === f.id ? { ...x, name } : x))));
    });
    const del = el("button", "icon-btn");
    del.title = "Remove folder (keeps what's in it)";
    del.innerHTML = icons.trash;
    // What it held - items and subfolders - moves up to where it was.
    twoTap(del, `folder:${f.id}`, () =>
      this.store.commit((d) => {
        const fs = d.folders ?? [];
        const parent = f.parent && fs.some((p) => p.id === f.parent) ? f.parent : undefined;
        d.folders = fs
          .filter((x) => x.id !== f.id)
          .map((x) => (x.id === parent ? { ...x, items: [...x.items, ...f.items] } : x.parent === f.id ? { ...x, parent } : x));
      }),
    );
    li.append(eye, label, ren, del);
    if (getLayout() === "pro") {
      li.dataset.inpwDrop = "folder"; li.dataset.inpwFolder = f.id; li.dataset.id = f.id;
      li.prepend(dragHandle(f.id, this.list, (target, id) => this.store.commit(d => moveItem(d, id, target, this.last?.bodies.map(b => b.id) ?? [])), true, target => {
        if (target.kind === "root") return true;
        if (target.kind !== "folder") return false;
        const dest = this.folders.find(x => x.id === target.id);
        if (!dest || dest.id === f.id) return false;
        let parent = target.position === "before" || target.position === "after" ? dest.parent : dest.id;
        const seen = new Set<string>();
        while (parent) {
          if (parent === f.id || seen.has(parent)) return false;
          seen.add(parent); parent = this.folders.find(x => x.id === parent)?.parent;
        }
        return true;
      }));
      const select = el("button", "icon-btn", "✓");
      select.title = "Select all bodies in group";
      select.disabled = !items.some(r => r.isBody);
      select.addEventListener("click", () => this.h.selectBodies?.(items.filter(r => r.isBody).map(r => r.id)));
      li.insertBefore(select, ren);
    }
    this.list.append(li);
  }

  /** The ticked items into folder `id` (out of whichever folder they were in). */
  private moveInto(id: string): void {
    const ids = [...this.grouped];
    this.spent();
    this.moving = false;
    this.store.commit((d) => (d.folders = (d.folders ?? []).map((f) => ({ ...f, items: f.id === id ? [...f.items.filter((x) => !ids.includes(x)), ...ids] : f.items.filter((x) => !ids.includes(x)) }))));
  }

  private check(id: string, on: boolean): void {
    if (on) this.checked.add(id);
    else this.checked.delete(id);
    this.render(this.last);
  }

  /** A folder of the ticked items; `parent`: inside that folder (a subfolder). */
  private async makeFolder(parent?: string): Promise<void> {
    const ids = [...this.grouped];
    const name = await this.h.askName(parent ? "New subfolder" : "New folder", `Folder ${this.folders.length + 1}`);
    if (!name) return;
    this.spent();
    this.picking = false;
    document.getElementById("items-pick")!.classList.remove("on");
    // An item lives in one folder at a time.
    this.store.commit((d) => {
      const rest = (d.folders ?? []).map((f) => ({ ...f, items: f.items.filter((x) => !ids.includes(x)) }));
      d.folders = [...rest, { id: `folder-${Date.now().toString(36)}`, name, items: ids, ...(parent ? { parent } : {}) }];
    });
  }
}

/** Each kind of construction plane's icon (its mark big, the plane small). */
/** Each kind of axis's icon (an axis from before they were told apart: the plain one). */
const AXIS_ICON: Record<string, IconName> = { face: "axisFace", edge: "axisEdge", round: "axisRound", "2pt": "axis2pt", planes: "axisPlanes" };

const PLANE_ICON: Record<string, IconName> = { offset: "planeOffset", mid: "planeMid", "3pt": "plane3pt", curve: "planeCurve", perp: "planePerp", angle: "planeAngle", parallel: "planeParallel" };
