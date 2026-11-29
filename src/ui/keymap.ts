// Shortcuts of one's own (Settings > Controls > Custom): which keys run which command.
//
// Every command has the shortcut the app gives it (or none). A shortcut set here goes over that: it is one to three
// presses in a row, each a key with or without Ctrl, Alt and Shift - "Q", "Ctrl+Shift+K", "G L". They are kept in the
// browser, per device. A command's own key stops running it once it has another (or none), unless that key is also
// some other command's that still has it.

/** A command a shortcut can be given to. */
export interface KeyCommand {
  /** "app:undo", "tool:Create › Extrude", "sketch:Line": where it works is its first part. */
  id: string;
  label: string;
  /** Where it is ("Create › Extrude"), where that says more than its name. */
  where?: string;
  /** The heading it is listed under. */
  group: string;
  /** The shortcut the app gives it ("E", "Ctrl+Z"). */
  def?: string;
  /** A sketch's tool that can be started from the model too (Line: a sketch is begun with it). */
  anywhere?: boolean;
  /** Run it: false where it cannot be run as things are (the key then goes on to mean what it did). */
  run(): boolean;
}

export type Scope = "model" | "sketch" | "other";

const STORE = "sg.keys";
const QUIET = new Set(["Control", "Shift", "Alt", "Meta", "AltGraph", "CapsLock", "NumLock", "ScrollLock", "Dead", "Unidentified", "Process", "OS", "Fn"]);

/** One press, as it is written: "Ctrl+Shift+K", "G", "?", "F2". Null for a modifier on its own. */
export function strokeOf(e: { key: string; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean; shiftKey?: boolean }): string | null {
  if (!e.key || QUIET.has(e.key)) return null;
  const one = e.key.length === 1;
  const name = e.key === " " ? "Space" : one ? e.key.toUpperCase() : e.key;
  // (A sign that needs Shift to be typed - "?" - is that sign, not Shift and something.)
  const shift = !!e.shiftKey && !(one && e.key !== " " && !/[a-z0-9]/i.test(e.key));
  return [e.ctrlKey || e.metaKey ? "Ctrl" : "", e.altKey ? "Alt" : "", shift ? "Shift" : "", name].filter(Boolean).join("+");
}

/** Why a shortcut cannot be this (null: it can). */
export function refused(combo: string): string | null {
  const first = combo.split(" ")[0];
  if (/^(Escape|Enter|Tab|Backspace|Delete)$/.test(first)) return `${first} has its own job in every tool`;
  if (/^[0-9.,\-(]$/.test(first) || first === "Space") return "Digits, signs and Space type values into the tools";
  return null;
}

function load(): Record<string, string> {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? "{}") as unknown;
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([, x]) => typeof x === "string")) as Record<string, string>;
  } catch {
    // (No storage, or not what was kept: the app's own shortcuts.)
  }
  return {};
}

let custom: Record<string, string> = load();
const listeners = new Set<() => void>();

/** The shortcuts set by hand: a command's id to its shortcut ("" for none at all). */
export const customKeys = {
  get all(): Readonly<Record<string, string>> {
    return custom;
  },
  /** A shortcut for a command; null: the app's own again. */
  set(id: string, combo: string | null): void {
    const next = { ...custom };
    if (combo === null) delete next[id];
    else next[id] = combo;
    this.replace(next);
  },
  replace(next: Record<string, string>): void {
    custom = next;
    try {
      if (Object.keys(next).length) localStorage.setItem(STORE, JSON.stringify(next));
      else localStorage.removeItem(STORE);
    } catch {
      // (Kept for this visit only.)
    }
    listeners.forEach((fn) => fn());
  },
  onChange(fn: () => void): void {
    listeners.add(fn);
  },
};

const scopeOf = (id: string) => id.split(":")[0];
/** Can the two be on at the same time (so one key cannot be both)? A sketch's tools and the model's are not. */
const together = (a: string, b: string) => scopeOf(a) === "app" || scopeOf(b) === "app" || scopeOf(a) === scopeOf(b);

/** The shortcut a command has now: its own by hand, or the app's (undefined: none). */
export function keyOf(c: KeyCommand, set: Readonly<Record<string, string>> = custom): string | undefined {
  return c.id in set ? set[c.id] || undefined : c.def;
}

/**
 * What stands in the way of giving `combo` to command `id`: another command set by hand to the same keys, or to
 * keys that begin the same way ("G" and "G L" cannot both be: the first would always run before the second).
 */
export function clash(combo: string, id: string, cmds: KeyCommand[], set: Readonly<Record<string, string>> = custom): { with: KeyCommand; how: "same" | "start" } | null {
  for (const c of cmds) {
    const have = set[c.id];
    if (c.id === id || !have || !together(c.id, id)) continue;
    if (have === combo) return { with: c, how: "same" };
    if (have.startsWith(`${combo} `) || combo.startsWith(`${have} `)) return { with: c, how: "start" };
  }
  return null;
}

/** The commands whose own (the app's) shortcut is `combo` and still is, among those that work in a scope with `id`. */
export function sharesDefault(combo: string, id: string, cmds: KeyCommand[], set: Readonly<Record<string, string>> = custom): KeyCommand[] {
  return cmds.filter((c) => c.id !== id && c.def === combo && !(c.id in set) && together(c.id, id));
}

const inScope = (c: KeyCommand, scope: Scope) => {
  const s = scopeOf(c.id);
  return s === "app" || (scope === "model" && (s === "tool" || (s === "sketch" && !!c.anywhere))) || (scope === "sketch" && s === "sketch");
};

/**
 * Keys as they are pressed, matched against the shortcuts set by hand. `press` says what became of one: "run" (a
 * command ran), "wait" (the start of a longer shortcut: more to come), "off" (the app's own key of a command that
 * has been given another: it does nothing now), or null (not one of these: it means what it always did).
 */
export class KeyRunner {
  private held: string[] = [];
  private at = 0;

  constructor(
    private commands: () => KeyCommand[],
    private scope: () => Scope,
    /** How long a shortcut of several presses waits for its next one (ms). */
    private patience = 1200,
  ) {}

  press(stroke: string, now = Date.now()): "run" | "wait" | "off" | null {
    const set = customKeys.all;
    if (!Object.keys(set).length) return null;
    if (now - this.at > this.patience) this.held = [];
    this.at = now;
    const cmds = this.commands();
    const scope = this.scope();
    const mine = cmds.filter((c) => set[c.id] && inScope(c, scope));
    const seq = [...this.held, stroke].slice(-3);
    // The longest run of presses that is a shortcut (or the start of one) wins.
    for (let n = seq.length; n >= 1; n--) {
      const tail = seq.slice(-n).join(" ");
      const exact = mine.filter((c) => set[c.id] === tail);
      if (exact.length) {
        this.held = [];
        for (const c of exact) if (c.run()) return "run";
        // (None of them can be run as things are: the key is no one's just now.)
        break;
      }
      if (mine.some((c) => set[c.id].startsWith(`${tail} `))) {
        this.held = seq.slice(-n);
        return "wait";
      }
    }
    this.held = [];
    // The app's own key of commands that all have another shortcut now: it runs nothing.
    const owners = cmds.filter((c) => c.def === stroke && inScope(c, scope));
    if (owners.length && owners.every((c) => c.id in set)) return "off";
    return null;
  }
}

/**
 * The shortcut to show beside a command's name on a button: the one set by hand, where there is one (nothing where
 * it was set to none), else the app's own as given.
 */
export function shownKey(label: string, def: string | undefined, sketch: boolean): string | undefined {
  const keys = Object.keys(custom);
  if (!keys.length) return def;
  const id = keys.find((k) => (sketch ? k === `sketch:${label}` : k.startsWith("tool:") && (k === `tool:${label}` || k.endsWith(` › ${label}`))));
  return id === undefined ? def : custom[id] || undefined;
}
