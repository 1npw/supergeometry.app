import { getLayout } from "./layout";
import "./floatingPanel.css";

export function initFloatingPanel(): void {
  const element = document.getElementById("items");
  if (!element || document.getElementById("inpw-items-handle")) return;
  const panel: HTMLElement = element;

  const header = document.createElement("div");
  header.id = "inpw-items-handle";

  const grip = document.createElement("span");
  grip.className = "inpw-panel-grip";
  grip.textContent = "⠿";
  grip.title = "Drag to move panel";

  const title = document.createElement("span");
  title.textContent = "Project explorer";
  title.className = "inpw-panel-title";

  const collapse = document.createElement("button");
  collapse.type = "button";

  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = "↺";
  reset.title = "Reset panel position";

  header.append(grip, title, reset, collapse);
  panel.prepend(header);

  let collapsed = false;
  let position: { x: number; y: number } | null = null;

  function key(): string {
    return "inpw.items." +
      (window.innerWidth >= window.innerHeight
        ? "landscape" : "portrait");
  }

  function load(): void {
    position = null;
    collapsed = false;

    try {
      const saved = JSON.parse(
        localStorage.getItem(key()) || "null"
      );

      if (saved) {
        position = saved.position;
        collapsed = !!saved.collapsed;
      }
    } catch {}
  }

  function save(): void {
    try {
      localStorage.setItem(key(), JSON.stringify({
        position, collapsed
      }));
    } catch {}
  }

  function minimumTop(): number {
    const topbar = document.getElementById("topbar");
    const ribbon =
      document.querySelector<HTMLElement>("#sentence .sn-line")
      ?? document.getElementById("toolbar");

    let top = Math.max(
      8,
      topbar?.getBoundingClientRect().bottom || 0
    );

    if (getLayout() === "pro" && ribbon &&
        ribbon.getBoundingClientRect().height > 0) {
      top = Math.max(
        top, ribbon.getBoundingClientRect().bottom
      );
    }

    const tag = document.querySelector<HTMLElement>(
      "#sentence .sn-tag:not([hidden])"
    );

    if (getLayout() === "pro" && tag &&
        tag.getBoundingClientRect().height > 0) {
      top = Math.max(
        top, tag.getBoundingClientRect().bottom
      );
    }

    return top + 10;
  }

  function place(): void {
    if (getLayout() !== "pro") {
      panel.style.removeProperty("--inpw-panel-x");
      panel.style.removeProperty("--inpw-panel-y");
      panel.style.removeProperty("--inpw-panel-height");
      panel.classList.remove("inpw-collapsed");
      return;
    }

    panel.classList.toggle("inpw-collapsed", collapsed);

    collapse.textContent = collapsed ? "⌄" : "⌃";
    collapse.title = collapsed ? "Expand panel" : "Collapse panel";
    collapse.setAttribute("aria-expanded", String(!collapsed));

    const top = minimumTop();

    const x = Math.max(8, Math.min(
      position?.x ?? 8,
      window.innerWidth - panel.offsetWidth - 8
    ));

    const y = Math.max(top, Math.min(
      position?.y ?? top,
      window.innerHeight - 110
    ));

    panel.style.setProperty("--inpw-panel-x", `${x}px`);
    panel.style.setProperty("--inpw-panel-y", `${y}px`);

    panel.style.setProperty(
      "--inpw-panel-height",
      `${Math.max(60, window.innerHeight - y - 85)}px`
    );
  }

  collapse.addEventListener("click", () => {
    collapsed = !collapsed;
    place();
    save();
  });

  reset.addEventListener("click", () => {
    position = null;
    place();
    save();
  });

  let drag: {
    id: number;
    x: number;
    y: number;
    left: number;
    top: number;
  } | null = null;

  header.addEventListener("pointerdown", e => {
    if ((e.target as HTMLElement).closest("button")) return;
    if (getLayout() !== "pro") return;
    if (e.button !== 0) return;

    const rect = panel.getBoundingClientRect();

    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      left: rect.left,
      top: rect.top
    };

    header.setPointerCapture(e.pointerId);
    e.preventDefault();
    e.stopPropagation();
  });

  header.addEventListener("pointermove", e => {
    if (!drag || drag.id !== e.pointerId) return;

    position = {
      x: drag.left + e.clientX - drag.x,
      y: drag.top + e.clientY - drag.y
    };

    place();
    e.preventDefault();
  });

  function finish(): void {
    if (!drag) return;
    const rect = panel.getBoundingClientRect();
    position = { x: rect.left, y: rect.top };
    drag = null;
    save();
  }

  header.addEventListener("pointerup", finish);
  header.addEventListener("pointercancel", finish);
  header.addEventListener("lostpointercapture", finish);

  let orientation = key();

  window.addEventListener("resize", () => {
    if (orientation !== key()) {
      orientation = key();
      load();
    }

    requestAnimationFrame(place);
  });

  window.addEventListener("inpw-layout", () => {
    load();
    requestAnimationFrame(place);
  });

  const observer = new ResizeObserver(() => {
    requestAnimationFrame(place);
  });

  for (const id of ["topbar", "toolbar", "sentence"]) {
    const element = document.getElementById(id);
    if (element) observer.observe(element);
  }

  new MutationObserver(() => {
    requestAnimationFrame(place);
  }).observe(panel, {
    attributes: true,
    attributeFilter: ["class"]
  });

  load();
  place();
}
