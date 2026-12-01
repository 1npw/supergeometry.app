export type LayoutMode = "super" | "pro";

const KEY = "inpw.layout.v1";

let mode: LayoutMode = "super";

try {
  if (localStorage.getItem(KEY) === "pro") {
    mode = "pro";
  }
} catch {}

export function getLayout(): LayoutMode {
  return mode;
}

export function setLayout(next: LayoutMode): void {
  mode = next;

  document.documentElement.dataset.inpwLayout = mode;

  try {
    localStorage.setItem(KEY, mode);
  } catch {}

  document.getElementById("flyout")
    ?.setAttribute("hidden", "");

  window.dispatchEvent(
    new CustomEvent("inpw-layout", {
      detail: mode
    })
  );

  window.dispatchEvent(new Event("resize"));
}

export function initProLayout(): void {
  setLayout(mode);
}
