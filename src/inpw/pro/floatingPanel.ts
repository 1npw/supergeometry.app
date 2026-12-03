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
  const resize = document.createElement("button");
  resize.type = "button";
  resize.id = "inpw-items-resize";
  resize.title = "Drag to resize explorer";
  resize.setAttribute("aria-label", resize.title);
  resize.textContent = "◢";
  panel.append(resize);

  let collapsed = true;
  let dimensions: { width: number; height: number } | null = null;
  let position: { x: number; y: number } | null = null;

  function key(): string {
    return "inpw.items." +
      (window.innerWidth >= window.innerHeight
        ? "landscape" : "portrait");
  }

  function load(): void {
    position = null;
    dimensions = null;

    try {
      const saved = JSON.parse(
        localStorage.getItem(key()) || "null"
      );

      if (saved) {
        if (Number.isFinite(saved.position?.x) && Number.isFinite(saved.position?.y)) position = saved.position;
        if (Number.isFinite(saved.dimensions?.width) && Number.isFinite(saved.dimensions?.height)) dimensions = saved.dimensions;
      }
    } catch {}
  }

  function save(): void {
    try {
      localStorage.setItem(key(), JSON.stringify({
        position, dimensions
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
      panel.style.removeProperty("--inpw-panel-width");
      panel.style.removeProperty("--inpw-panel-size");
      panel.classList.remove("inpw-collapsed");
      return;
    }

    panel.classList.toggle("inpw-collapsed", collapsed);

    collapse.textContent = collapsed ? "⌄" : "⌃";
    collapse.title = collapsed ? "Expand panel" : "Collapse panel";
    collapse.setAttribute("aria-expanded", String(!collapsed));

    const top = Math.min(minimumTop(), Math.max(8, window.innerHeight - 160));

    const width = Math.min(Math.max(220, dimensions?.width ?? 300), Math.max(100, window.innerWidth - 16));
    panel.style.setProperty("--inpw-panel-width", `${width}px`);
    const x = Math.max(8, Math.min(
      position?.x ?? 8,
      window.innerWidth - width - 8
    ));

    const headerHeight = Math.max(48, header.getBoundingClientRect().height);
    const bottomReserve = collapsed ? headerHeight : Math.max(150, headerHeight + 100);
    const y = Math.max(8, Math.min(
      position?.y ?? top,
      window.innerHeight - bottomReserve - 8
    ));

    panel.style.setProperty("--inpw-panel-x", `${x}px`);
    panel.style.setProperty("--inpw-panel-y", `${y}px`);

    const available = Math.max(headerHeight, window.innerHeight - y - 8);
    panel.style.setProperty("--inpw-panel-height", `${available}px`);
    panel.style.setProperty("--inpw-panel-size", dimensions ? `${Math.min(available, Math.max(120, dimensions.height))}px` : "auto");
  }

  collapse.addEventListener("click", () => {
    collapsed = !collapsed;
    place();
    save();
  });

  reset.addEventListener("click", () => {
    position = null;
    dimensions = null;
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

  let sizing: { id: number; x: number; y: number; width: number; height: number } | null = null;
  resize.addEventListener("pointerdown", e => {
    if (getLayout() !== "pro" || e.button !== 0) return;
    const rect = panel.getBoundingClientRect();
    sizing = { id: e.pointerId, x: e.clientX, y: e.clientY, width: rect.width, height: rect.height };
    resize.setPointerCapture(e.pointerId);
    e.preventDefault(); e.stopPropagation();
  });
  resize.addEventListener("pointermove", e => {
    if (!sizing || sizing.id !== e.pointerId) return;
    const rect = panel.getBoundingClientRect();
    dimensions = { width: Math.min(Math.max(220, sizing.width + e.clientX - sizing.x), window.innerWidth - rect.left - 8), height: Math.max(120, sizing.height + e.clientY - sizing.y) };
    place(); e.preventDefault(); e.stopPropagation();
  });
  const finishSize = () => { if (sizing) { sizing = null; save(); } };
  resize.addEventListener("pointerup", finishSize);
  resize.addEventListener("pointercancel", finishSize);
  resize.addEventListener("lostpointercapture", finishSize);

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
  // Keep the native panel open so its custom collapsed header remains reachable.
  if (getLayout() === "pro" && !panel.classList.contains("open")) {
    document.getElementById("items-btn")?.click();
  }
  place();
}
