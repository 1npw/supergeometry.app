// Settings > Controls > Custom: every command with its shortcut, and a way to give each one of your own.
//
// A row per command, under the heading it is found under in the app. Its key is a button: tap it, then press the
// keys - one press, or two or three in a row, each with or without Ctrl, Alt and Shift. Backspace takes the shortcut
// away, Esc leaves it as it was. The small arrow beside a changed one puts the app's own back.

import { icons } from "./icons";
import { clash, customKeys, keyOf, refused, sharesDefault, strokeOf, type KeyCommand } from "./keymap";
import { el } from "./ui";

let source: (() => KeyCommand[]) | null = null;

/** Where the commands come from (the app says, once). */
export function setKeySource(fn: () => KeyCommand[]): void {
  source = fn;
}

/** How many shortcuts have been set by hand. */
export function customCount(): number {
  return Object.keys(customKeys.all).length;
}

export function showKeys(): void {
  if (!source || document.querySelector(".dialog.keys")) return;
  const cmds = source();
  const back = el("div", "dialog-back");
  const box = el("div", "dialog shortcuts keys");
  const head = el("div", "library-head");
  head.append(el("div", "panel-title", "Custom shortcuts"));
  const closeBtn = el("button", "icon-btn library-close");
  closeBtn.type = "button";
  closeBtn.title = "Close";
  closeBtn.innerHTML = icons.close;
  head.append(closeBtn);
  const find = document.createElement("input");
  find.className = "keys-find";
  find.type = "search";
  find.placeholder = "Find a command";
  find.autocomplete = "off";
  find.spellcheck = false;
  const note = el("div", "dialog-note keys-note", "");
  const body = el("div", "shortcuts-body keys-body");
  const foot = el("div", "keys-foot");
  const resetAll = el("button", "text-btn", "Reset all");
  resetAll.type = "button";
  foot.append(resetAll);
  box.append(head, find, note, body, foot);
  back.append(box);

  const idle = matchMedia("(any-pointer: fine)").matches
    ? "Tap a shortcut, then press its keys: one press, or two or three in a row, with or without Ctrl, Alt and Shift."
    : "Shortcuts need a keyboard. With one connected: tap a shortcut, then press its keys.";
  const say = (text: string, bad = false) => {
    note.textContent = text;
    note.classList.toggle("bad", bad);
  };
  say(idle);

  let rec: { id: string; strokes: string[]; timer: number } | null = null;
  const stop = () => {
    if (rec) window.clearTimeout(rec.timer);
    rec = null;
  };

  const draw = () => {
    const q = find.value.trim().toLowerCase();
    const scrolled = body.scrollTop;
    body.replaceChildren();
    let group = "";
    for (const c of cmds) {
      if (q && !`${c.label} ${c.where ?? ""} ${c.group}`.toLowerCase().includes(q)) continue;
      if (c.group !== group) body.append(el("div", "shortcuts-group", (group = c.group)));
      const row = el("div", "keys-row");
      const name = el("div", "keys-name");
      name.append(el("span", "", c.label));
      if (c.where && c.where !== c.label) name.append(el("small", "", c.where));
      const key = el("button", "keys-key");
      key.type = "button";
      const on = rec?.id === c.id;
      const now = keyOf(c);
      const changed = c.id in customKeys.all;
      key.textContent = on ? (rec!.strokes.length ? `${rec!.strokes.join("  ")} …` : "Press keys…") : (now ?? "None");
      key.classList.toggle("recording", on);
      key.classList.toggle("none", !on && !now);
      key.classList.toggle("changed", changed);
      key.title = on ? "Backspace: no shortcut. Esc: leave it as it was." : "Tap, then press the keys";
      key.addEventListener("click", () => {
        if (rec?.id === c.id) return (stop(), say(idle), draw());
        stop();
        rec = { id: c.id, strokes: [], timer: 0 };
        say(`${c.label}: press the keys now. Backspace for no shortcut, Esc to leave it as it was.`);
        draw();
      });
      const undo = el("button", "icon-btn keys-reset");
      undo.type = "button";
      undo.title = c.def ? `Back to ${c.def}` : "Back to no shortcut";
      undo.innerHTML = icons.undo;
      undo.style.visibility = changed ? "" : "hidden";
      undo.addEventListener("click", () => (stop(), customKeys.set(c.id, null), say(`${c.label}: ${c.def ? `back to ${c.def}` : "no shortcut again"}.`), draw()));
      row.append(name, key, undo);
      body.append(row);
    }
    if (!body.children.length) body.append(el("div", "dialog-note", "No command of that name."));
    body.scrollTop = scrolled;
    resetAll.disabled = !customCount();
  };

  /** The keys pressed for a command are in: set them, or say why not. */
  const take = () => {
    const r = rec;
    stop();
    const c = r && cmds.find((x) => x.id === r.id);
    if (!r || !c || !r.strokes.length) return draw();
    const combo = r.strokes.join(" ");
    const why = refused(combo);
    const hit = why ? null : clash(combo, c.id, cmds);
    if (why) say(`${combo} cannot be a shortcut: ${why}.`, true);
    else if (hit?.how === "start") say(`${combo} cannot be ${c.label}'s: ${hit.with.label} has ${customKeys.all[hit.with.id]}, which begins the same way.`, true);
    else {
      const also: string[] = [];
      // (The same keys set for another command: they are this one's now, and that one has its own again.)
      if (hit) (customKeys.set(hit.with.id, null), also.push(`taken from ${hit.with.label}`));
      const shared = sharesDefault(combo, c.id, cmds);
      if (shared.length) also.push(`it is ${shared.map((x) => x.label).join(" and ")}'s own key too: this runs first`);
      customKeys.set(c.id, combo === c.def ? null : combo);
      say(`${c.label}: ${combo}${also.length ? ` (${also.join("; ")})` : ""}.`);
    }
    draw();
  };

  const close = () => {
    stop();
    back.remove();
    window.removeEventListener("keydown", onKey, true);
  };
  const onKey = (e: KeyboardEvent) => {
    // (No key gets past this window to the app while it is open.)
    e.stopImmediatePropagation();
    if (!rec) {
      if (e.key === "Escape") (e.preventDefault(), close());
      return;
    }
    e.preventDefault();
    const c = cmds.find((x) => x.id === rec!.id);
    if (e.key === "Escape") return (stop(), say(idle), draw());
    if ((e.key === "Backspace" || e.key === "Delete") && !rec.strokes.length) {
      stop();
      if (c) (customKeys.set(c.id, c.def ? "" : null), say(`${c.label}: no shortcut.`));
      return draw();
    }
    const s = strokeOf(e);
    if (!s) return;
    rec.strokes.push(s);
    window.clearTimeout(rec.timer);
    // (Three presses at most; fewer, once nothing more has come for a moment.)
    if (rec.strokes.length >= 3) return take();
    rec.timer = window.setTimeout(take, 1100);
    draw();
  };

  find.addEventListener("input", () => (stop(), draw()));
  find.addEventListener("keydown", (e) => e.key !== "Escape" && e.stopPropagation());
  resetAll.addEventListener("click", () => (stop(), customKeys.replace({}), say("Every shortcut is the app's own again."), draw()));
  closeBtn.addEventListener("click", close);
  back.addEventListener("pointerdown", (ev) => ev.target === back && close());
  window.addEventListener("keydown", onKey, true);
  document.body.append(back);
  draw();
}
