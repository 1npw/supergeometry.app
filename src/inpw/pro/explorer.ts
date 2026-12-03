import type { ProjectDoc, Feature } from "../../doc/types";
import { BODY_COLORS, DEFAULT_BODY_COLOR, bodyColor } from "../../doc/types";
import { materialOf } from "../../bim/materials";
import "./explorer.css";

type Target = { kind: "root" } | { kind: "folder" | "body"; id: string; position?: "before" | "after" | "inside" };
export function orderedBodies<T extends { id: string }>(bodies: T[], order?: string[]): T[] {
  const ranks = new Map((Array.isArray(order) ? order : []).map((id, i) => [id, i]));
  return [...bodies].sort((a,b) => (ranks.get(a.id) ?? Infinity) - (ranks.get(b.id) ?? Infinity));
}
/** Only folder membership and presentation order are changed. */
export function moveItem(d: ProjectDoc, id: string, target: Target, bodies: string[]): void {
  const folders = d.folders ?? [];
  const source = folders.find(f => f.id === id);
  if (source) {
    if (target.kind === "body") return;
    const dest = target.kind === "folder" ? folders.find(f => f.id === target.id) : undefined;
    if (target.kind === "folder" && (!dest || dest.id === id)) return;
    const sibling = dest && target.kind === "folder" && target.position !== "inside" && target.position !== undefined;
    const parent = sibling ? dest.parent : dest?.id;
    const seen = new Set<string>();
    for (let p = parent; p;) {
      if (p === id || seen.has(p)) return;
      seen.add(p);
      p = folders.find(f => f.id === p)?.parent;
    }
    if (parent) source.parent = parent; else delete source.parent;
    const order = folders.filter(f => f.id !== id);
    const index = sibling ? order.findIndex(f => f.id === dest.id) : -1;
    order.splice(index < 0 ? order.length : index + (target.kind === "folder" && target.position === "after" ? 1 : 0), 0, source);
    d.folders = order;
    return;
  }
  if (!bodies.includes(id) || (target.kind === "body" && (target.id === id || !bodies.includes(target.id)))) return;
  const fs = d.folders ?? [];
  if (target.kind === "body" && target.position === "inside") {
    const home = fs.find(f => f.items.includes(target.id));
    for (const f of fs) f.items = f.items.filter(x => x !== id && x !== target.id);
    let n = 1; while (fs.some(f => f.name === `Group ${n}`)) n++;
    d.folders = [...fs, {id: `folder-${crypto.randomUUID()}`, name: `Group ${n}`, items: [target.id, id], ...(home ? {parent: home.id} : {})}];
    return;
  }
  const home = target.kind === "folder" ? fs.find(f => f.id === target.id) : target.kind === "body" ? fs.find(f => f.items.includes(target.id)) : undefined;
  if (target.kind === "folder" && !home) return;
  for (const f of fs) f.items = f.items.filter(x => x !== id);
  if (home) {
    const at = target.kind === "body" ? home.items.indexOf(target.id) : -1;
    home.items.splice(at < 0 ? home.items.length : at + (target.kind === "body" && target.position === "after" ? 1 : 0), 0, id);
  } else {
    const order = orderedBodies(bodies.map(id => ({id})), d.inpwBodyOrder).map(b => b.id).filter(x => x !== id);
    const at = target.kind === "body" ? order.indexOf(target.id) : -1;
    order.splice(at < 0 ? order.length : at + (target.kind === "body" && target.position === "after" ? 1 : 0), 0, id);
    d.inpwBodyOrder = order;
  }
}
export function appearanceRow(d: ProjectDoc, id: string, depth: number, edit: (anchor: HTMLElement) => void): HTMLLIElement {
  const li = document.createElement("li"); li.className = "inpw-appearance-row";
  li.style.paddingLeft = `${26 + depth * 18}px`;
  const b = document.createElement("button"); b.className = "inpw-body-appearance"; b.dataset.body = id;
  const hex = bodyColor(d.colors?.[id]);
  const swatch = document.createElement("span"); swatch.className = "inpw-appearance-swatch"; swatch.style.backgroundColor = hex ?? DEFAULT_BODY_COLOR;
  const label = document.createElement("span");
  const color = BODY_COLORS.find(c => c.hex === hex)?.name ?? hex ?? "Default grey";
  const material = materialOf(d,id)?.name ?? "No material";
  const fade = Math.round((1 - (d.opacity?.[id] ?? 1)) * 100);
  label.textContent = `Appearance · ${color} · ${material}${fade ? ` · ${fade}% fade` : ""}`;
  b.title = label.textContent; b.append(swatch,label); b.addEventListener("click", () => edit(b)); li.append(b); return li;
}
/** Dedicated pointer handle keeps scrolling and selection gestures unchanged. */
export function dragHandle(id: string, list: HTMLElement, move: (target: Target, id: string) => void, folder = false, allowed: (target: Target) => boolean = () => true): HTMLButtonElement {
  const b = document.createElement("button"); b.className = "inpw-explorer-grip"; b.textContent = "⠿"; b.title = folder ? "Hold 2 seconds to reorder or nest folder" : "Hold 2 seconds, then drag between bodies to reorder or onto a body to group"; b.setAttribute("aria-label", b.title);
  b.addEventListener("contextmenu", e => e.preventDefault());
  b.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    try { b.setPointerCapture(e.pointerId); } catch { return; }
    let active = false, x = e.clientX, y = e.clientY, frame = 0;
    let hit: HTMLElement | null = null, target: Target | null = null;
    const ghost = document.createElement("div"); ghost.className = "inpw-drag-ghost";
    ghost.textContent = b.closest("li")?.querySelector(".items-name")?.textContent ?? "Body";
    const clear = () => { hit?.classList.remove("inpw-drop-active", "inpw-drop-before", "inpw-drop-after"); hit = null; target = null; };
    const update = () => {
      clear(); if (!active) return;
      ghost.style.left = `${x + 12}px`; ghost.style.top = `${y + 12}px`;
      const r = document.elementFromPoint(x,y)?.closest<HTMLElement>("[data-inpw-drop]");
      if (!r || !list.contains(r) || r.dataset.id === id) return;
      const kind = r.dataset.inpwDrop;
      if (!folder && kind === "body" && r.dataset.id) {
        const rect = r.getBoundingClientRect(), fraction = (y-rect.top)/rect.height;
        const position = fraction < .28 ? "before" : fraction > .72 ? "after" : "inside";
        target = {kind,id:r.dataset.id,position};
        r.classList.add(position === "inside" ? "inpw-drop-active" : `inpw-drop-${position}`);
      } else if (kind === "folder" && r.dataset.inpwFolder) { const rect = r.getBoundingClientRect(), fraction = (y-rect.top)/rect.height;
        const position = folder ? (fraction < .28 ? "before" : fraction > .72 ? "after" : "inside") : "inside";
        target = {kind,id:r.dataset.inpwFolder,position};
        r.classList.add(position === "inside" ? "inpw-drop-active" : `inpw-drop-${position}`); }
      else if (kind === "root") { target = {kind}; r.classList.add("inpw-drop-active"); }
      if (target) { hit = r; if (!allowed(target)) clear(); }
    };
    const tick = () => {
      if (!active || !b.isConnected) { cleanup(); return; }
      const r = list.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        if (y < r.top + 32) list.scrollTop -= 7;
        else if (y > r.bottom - 32) list.scrollTop += 7;
      }
      update(); frame = requestAnimationFrame(tick);
    };
    const timer = window.setTimeout(() => {
      if (!b.isConnected) { cleanup(); return; }
      active = true; b.classList.add("inpw-grip-active"); document.body.append(ghost);
      try { navigator.vibrate?.(20); } catch { /* optional */ }
      tick();
    }, 2000);
    function cleanup() {
      clearTimeout(timer); cancelAnimationFrame(frame); active = false; clear(); ghost.remove(); b.classList.remove("inpw-grip-active");
      b.removeEventListener("pointermove", motion); b.removeEventListener("pointerup", finish); b.removeEventListener("pointercancel", finish); b.removeEventListener("lostpointercapture", finish);
      if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
    }
    function motion(ev: PointerEvent) {
      if (ev.pointerId !== e.pointerId) return;
      x = ev.clientX; y = ev.clientY;
      if (!active && Math.hypot(x-e.clientX,y-e.clientY)>10) { cleanup(); return; }
      if (active) update();
    }
    function finish(ev: PointerEvent) {
      if (ev.pointerId !== e.pointerId) return;
      if (active && ev.type === "pointerup") { x=ev.clientX; y=ev.clientY; update(); }
      const dest = active && ev.type === "pointerup" ? target : null;
      cleanup(); if (dest) move(dest,id);
    }
    b.addEventListener("pointermove",motion); b.addEventListener("pointerup",finish); b.addEventListener("pointercancel",finish); b.addEventListener("lostpointercapture",finish);
  });
  return b;
}

/** Same explicit reference conventions as App.stepTargets; not inferred kernel provenance. */
export function bodySteps(features: Feature[], id: string): { feature: Feature; sketches: Feature[] }[] {
  const sketches = new Map(features.filter(f => f.type === "sketch").map(f => [f.id, f]));
  return features.flatMap(feature => {
    if (feature.type === "sketch" || feature.suppressed || feature.rolledBack) return [];
    const refs = new Set<string>(), sk = new Set<string>();
    function walk(v: unknown, key = ""): void {
      if (Array.isArray(v)) { v.forEach(x => walk(x,key)); return; }
      if (typeof v === "string") {
        if (["body","bodies","target"].includes(key)) refs.add(v);
        if (key === "sketch") sk.add(v);
      } else if (v && typeof v === "object") {
        for (const [k,x] of Object.entries(v)) if (k !== "exprs") walk(x,k);
      }
    }
    walk(feature);
    if (!(id === feature.id || id.startsWith(feature.id + ":") || refs.has(id))) return [];
    return [{feature, sketches: [...sk].flatMap(s => { const f = sketches.get(s); return f ? [f] : []; })}];
  });
}
export function shiftBody(d: ProjectDoc, id: string, delta: number, bodies: string[]): void {
  const folder = d.folders?.find(f => f.items.includes(id));
  const order = folder ? [...folder.items] : orderedBodies(bodies.map(id => ({id})),d.inpwBodyOrder).map(b => b.id);
  const grouped = new Set((d.folders ?? []).flatMap(f => f.items));
  const peers = order.filter(x => bodies.includes(x) && (folder || !grouped.has(x)));
  const other = peers[peers.indexOf(id) + delta];
  if (!other || !peers.includes(id)) return;
  const a = order.indexOf(id), b = order.indexOf(other);
  [order[a],order[b]] = [order[b],order[a]];
  if (folder) folder.items = order; else d.inpwBodyOrder = order;
}
