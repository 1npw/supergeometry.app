// How every value box takes typing, the same everywhere:
//
// - A box just tapped or clicked (or come to by Tab): what is typed takes the place of the number that is there -
//   nothing to delete first. A minus in front stays, so the size alone is typed.
// - Tapped or clicked again while it is the box in use: the caret goes where it was tapped, and typing adds there.
//
// A mouse has this from the box's own selection (the whole number is selected). A finger or a pencil never gets a
// real selection - it brings up the phone's Cut / Copy bar - so its caret sits at the end, and what a keyboard typed
// there was put after the number: 12 typed into a box showing 5 made 512. The on-screen number pad kept its own
// "first key replaces" - which a tap lost again, as the tap that opened the pad was taken for one that placed the
// caret. This is the one rule for all of them: the pad's keys, a keyboard beside a tablet, the phone's own keyboard
// with the pad switched off, and the boxes the pad does not open on.

/** The box whose next key types its number over (it was just come to). */
let fresh: HTMLInputElement | null = null;
const listeners: ((box: HTMLInputElement) => void)[] = [];

/** Told when a key typed a box's number over here (the number pad keeps its own place in the box in step). */
export function onTypedOver(fn: (box: HTMLInputElement) => void): void {
  listeners.push(fn);
}

/** A box for a number: one of the number pad's, or one that asks for a number keyboard. */
export function isValueBox(t: EventTarget | null): t is HTMLInputElement {
  return t instanceof HTMLInputElement && !t.readOnly && !t.disabled && (t.dataset.numpad === "1" || t.inputMode === "decimal" || t.inputMode === "numeric");
}

/** Is the box waiting for its number to be typed over? */
export function typesOver(box: HTMLInputElement): boolean {
  return fresh === box;
}

/** The box has been typed into, or its caret placed by hand: keys add from here on. */
export function typedInto(box: HTMLInputElement): void {
  if (fresh === box) fresh = null;
}

function put(box: HTMLInputElement, text: string): void {
  box.value = text;
  try {
    box.setSelectionRange(text.length, text.length);
  } catch {
    // (not a text box)
  }
  fresh = null;
  box.dispatchEvent(new Event("input", { bubbles: true }));
  for (const fn of listeners) fn(box);
}

if (typeof document !== "undefined") {
  // Come to: its number is typed over.
  document.addEventListener("focusin", (e) => {
    if (isValueBox(e.target)) fresh = e.target;
  });
  document.addEventListener("focusout", (e) => {
    if (fresh === e.target) fresh = null;
  });
  // Pressed while it is the box in use: the caret is being placed - keys add.
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (isValueBox(e.target) && document.activeElement === e.target) fresh = null;
    },
    true,
  );
  document.addEventListener(
    "beforeinput",
    (e) => {
      const t = e.target;
      if (!isValueBox(t) || fresh !== t) return;
      const [a, b] = [t.selectionStart ?? 0, t.selectionEnd ?? 0];
      // (A box that only shows where the pointer is - a line's length as it is drawn - has no sign of its own to keep.)
      const minus = t.value.startsWith("-") && t.dataset.follows !== "1" ? "-" : "";
      if (e.inputType === "deleteContentBackward" || e.inputType === "deleteContentForward") {
        // The first Backspace clears it all, sign too - then type it positive.
        e.preventDefault();
        return put(t, "");
      }
      if (e.inputType !== "insertText" || !e.data) return void (fresh = null);
      const number = /^[\d.,]+$/.test(e.data);
      // The whole number selected (a mouse's click): typed over by the box itself - with the minus left out of what is selected.
      if (a !== b) {
        fresh = null;
        if (number && minus && a === 0 && b === t.value.length) t.setSelectionRange(1, b);
        return;
      }
      // A caret (a finger's, a pencil's): typed over here. A minus typed first starts a negative number afresh.
      e.preventDefault();
      put(t, (number ? minus : "") + e.data);
    },
    true,
  );
}
