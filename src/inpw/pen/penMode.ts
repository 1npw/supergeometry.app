import "./penMode.css";

const KEY = "inpw.pen.enabled";

let enabled = false;
let collapsed = false;
let manual = false;
let barrel = false;

try {
  enabled = localStorage.getItem(KEY) === "true";
} catch {}

export function penModeEnabled(): boolean {
  return enabled;
}

export function setPenCollapsed(value: boolean): void {
  collapsed = enabled && value;

  document.documentElement.dataset.inpwPenCollapsed =
    String(collapsed);

  const button = document.getElementById("inpw-pen-expand");

  if (button) {
    button.hidden = !enabled;
    button.textContent = collapsed ? "▾" : "▴";
    button.setAttribute("aria-expanded", String(!collapsed));
  }
}

export function setPenMode(value: boolean): void {
  enabled = value;

  const native = (window as Window & {
    InpwPen?: {
      setEnabled(value: boolean): void;
    };
  }).InpwPen;

  native?.setEnabled(enabled);

  manual = false;
  barrel = false;

  try {
    localStorage.setItem(KEY, String(value));
  } catch {}

  document.documentElement.dataset.inpwPen =
    String(enabled);

  setPenCollapsed(false);

  const item = document.getElementById("m-inpw-pen");

  if (item) {
    item.textContent =
      `S Pen mode: ${enabled ? "On" : "Off"}`;
  }

  if (!enabled) {
    window.dispatchEvent(new Event("inpw-pen-close"));
  }
}

export function initPenMode(): void {
  if (document.getElementById("inpw-pen-expand")) return;

  const expand = document.createElement("button");

  expand.id = "inpw-pen-expand";
  expand.type = "button";
  expand.className = "text-btn";
  expand.title = "Show or hide tool ribbon";

  expand.addEventListener("click", () => {
    manual = collapsed;
    setPenCollapsed(!collapsed);
  });

  const logo = document.getElementById("inpw-logo");

  if (logo) logo.after(expand);
  else document.body.append(expand);

  const menu = document.getElementById("more-menu");

  if (menu) {
    const item = document.createElement("button");

    item.id = "m-inpw-pen";
    item.type = "button";

    item.addEventListener("click", () => {
      setPenMode(!enabled);
      menu.hidden = true;
    });

    menu.append(item);
  }

  // Handle both native Android and browser pen events.
  window.addEventListener("inpw-pen-wheel", () => {
    if (!enabled) return;

    if (!manual) {
      setPenCollapsed(true);
    }
  });

  const detect = (e: PointerEvent) => {
    if (!enabled) return;

    if (e.pointerType === "mouse") {
      if (e.type === "pointerdown") {
        manual = false;
        setPenCollapsed(false);
      }
      return;
    }

    if (e.pointerType === "touch") {
      const target = e.target as Element;

      if (
        e.type === "pointerdown" &&
        target.closest("canvas")
      ) {
        manual = false;
        setPenCollapsed(false);
      }

      return;
    }

    if (e.pointerType !== "pen") return;

    const target = e.target as Element;

    if (!target.closest("canvas")) return;

    if (!manual) setPenCollapsed(true);

    const pressed =
      (e.buttons & 2) !== 0 || e.button === 2;

    if (pressed && !barrel) {
      barrel = true;

      e.preventDefault();
      e.stopImmediatePropagation();

      window.dispatchEvent(
        new CustomEvent("inpw-pen-wheel", {
          detail: { x: e.clientX, y: e.clientY }
        })
      );

      return;
    }

    if (!pressed) barrel = false;

    if (pressed) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };

  document.addEventListener("pointermove", detect, true);
  document.addEventListener("pointerdown", detect, true);

  document.addEventListener("pointerup", () => {
    barrel = false;
  }, true);

  document.addEventListener("pointercancel", () => {
    barrel = false;
  }, true);

  window.addEventListener("inpw-layout", () => {
    manual = false;
    barrel = false;
    setPenCollapsed(false);
    window.dispatchEvent(new Event("inpw-pen-close"));
  });

  setPenMode(enabled);
}
