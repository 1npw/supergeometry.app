// Run: npx tsx tests/keymap.test.ts
// Shortcuts set by hand: how a press is written, which are refused, which clash, and what a press runs.
import { clash, customKeys, keyOf, KeyRunner, refused, sharesDefault, shownKey, strokeOf, type KeyCommand, type Scope } from "../src/ui/keymap";
import { check, done } from "./kit";

const ran: string[] = [];
let can = true;
const cmd = (id: string, label: string, def?: string): KeyCommand => ({ id, label, group: "x", def, run: () => (can ? (ran.push(id), true) : false) });
const cmds = [cmd("app:undo", "Undo", "Ctrl+Z"), cmd("tool:Create › Extrude", "Extrude", "E"), cmd("tool:Modify › Offset Face", "Offset Face", "E"), cmd("tool:Modify › Fillet", "Fillet", "F"), { ...cmd("sketch:Line", "Line", "L"), anywhere: true }, cmd("sketch:Extend", "Extend", "E"), cmd("tool:Modify › Shell", "Shell", "H")];
let scope: Scope = "model";
const runner = () => new KeyRunner(() => cmds, () => scope);
const reset = () => (customKeys.replace({}), (ran.length = 0), (can = true), (scope = "model"));

check("a letter is written in capitals", strokeOf({ key: "k" }) === "K");
check("with Ctrl, Alt and Shift, in that order", strokeOf({ key: "k", ctrlKey: true, altKey: true, shiftKey: true }) === "Ctrl+Alt+Shift+K");
check("the Mac's command key is Ctrl", strokeOf({ key: "z", metaKey: true }) === "Ctrl+Z");
check("a sign typed with Shift is the sign", strokeOf({ key: "?", shiftKey: true }) === "?");
check("a modifier on its own is no press", strokeOf({ key: "Shift", shiftKey: true }) === null && strokeOf({ key: "Control", ctrlKey: true }) === null);
check("Space and the named keys by name", strokeOf({ key: " ", ctrlKey: true }) === "Ctrl+Space" && strokeOf({ key: "F2" }) === "F2" && strokeOf({ key: "ArrowUp", shiftKey: true }) === "Shift+ArrowUp");

check("Escape, Enter, digits and Space are refused; a letter, Ctrl+digit and two letters are not", !!refused("Escape") && !!refused("Enter") && !!refused("5") && !!refused("Space") && !refused("Q") && !refused("Ctrl+5") && !refused("G L"));

reset();
{
  const r = runner();
  check("nothing set by hand: every key means what it did", r.press("E") === null && r.press("Q") === null && !ran.length);
  customKeys.set("tool:Create › Extrude", "Q");
  check("Extrude given Q: Q runs it", r.press("Q") === "run" && ran.join() === "tool:Create › Extrude");
  check("...and E still means what it did (Offset Face has it yet)", r.press("E") === null);
  customKeys.set("tool:Modify › Offset Face", "");
  check("...Offset Face given none as well: E runs nothing in the model", r.press("E") === "off");
  scope = "sketch";
  check("...but in a sketch E is still Extend's", r.press("E") === null);
  check("...and Q, a model tool's, is no one's there", r.press("Q") === null);
  check("the shortcut shown: Q for Extrude, none for Offset Face, the app's own for Fillet", keyOf(cmds[1]) === "Q" && keyOf(cmds[2]) === undefined && keyOf(cmds[3]) === "F");
  check("...and beside the names on the buttons", shownKey("Extrude", "E", false) === "Q" && shownKey("Offset Face", "E", false) === undefined && shownKey("Fillet", "F", false) === "F" && shownKey("Extend", "E", true) === "E");
}
reset();
{
  const r = runner();
  customKeys.set("tool:Modify › Fillet", "G L");
  ran.length = 0;
  check("two presses in a row: the first waits", r.press("G", 1000) === "wait" && !ran.length);
  check("...the second runs it", r.press("L", 1400) === "run" && ran.join() === "tool:Modify › Fillet");
  ran.length = 0;
  check("...too long between them: nothing", r.press("G", 5000) === "wait" && r.press("L", 9000) === null && !ran.length);
  check("...another key between them: nothing", r.press("G", 10000) === "wait" && r.press("X", 10100) === null && r.press("L", 10200) === null && !ran.length);
  customKeys.set("tool:Modify › Shell", "Ctrl+K Ctrl+J Ctrl+L");
  check("three presses with Ctrl held", r.press("Ctrl+K", 20000) === "wait" && r.press("Ctrl+J", 20100) === "wait" && r.press("Ctrl+L", 20200) === "run" && ran.join() === "tool:Modify › Shell");
}
reset();
{
  customKeys.set("tool:Modify › Fillet", "G L");
  check("the same keys for another model tool: a clash", clash("G L", "tool:Modify › Shell", cmds)?.how === "same");
  check("keys that begin another's: a clash", clash("G", "tool:Modify › Shell", cmds)?.how === "start" && clash("G L M", "tool:Modify › Shell", cmds)?.how === "start");
  check("the same keys for a sketch's tool: no clash (they are never on together)", clash("G L", "sketch:Line", cmds) === null);
  check("...for Undo, which works everywhere: a clash", clash("G L", "app:undo", cmds)?.how === "same");
  check("its own keys again: no clash", clash("G L", "tool:Modify › Fillet", cmds) === null);
  check("E for Shell: Extrude and Offset Face have it by default (Extend, a sketch's, does not count)", sharesDefault("E", "tool:Modify › Shell", cmds).map((c) => c.label).join() === "Extrude,Offset Face");
}
reset();
{
  const r = runner();
  customKeys.set("app:undo", "Alt+U");
  scope = "other";
  check("with another tool open, the app's commands still run", r.press("Alt+U") === "run" && ran.join() === "app:undo");
  check("...and Ctrl+Z, Undo's own, is off now", r.press("Ctrl+Z") === "off");
  can = false;
  ran.length = 0;
  check("a command that cannot be run just now: the key means what it did", r.press("Alt+U") === null && !ran.length);
}
reset();
done();
