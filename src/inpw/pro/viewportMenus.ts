import { getLayout } from "./layout";
import "./viewportMenus.css";

export function initViewportMenus(): void {
  const inspectElement = document.getElementById("left-col");
  const viewElement = document.getElementById("right-col");

  if (!inspectElement || !viewElement) return;
  const inspect: HTMLElement = inspectElement;
  const view: HTMLElement = viewElement;
  if (document.getElementById("inpw-viewport-menus")) return;

  const host = document.createElement("div");
  host.id = "inpw-viewport-menus";

  let opened: HTMLElement | null = null;

  function close(): void {
    opened = null;
    inspect.classList.remove("inpw-menu-open");
    view.classList.remove("inpw-menu-open");

    host.querySelectorAll("button").forEach(b => {
      b.setAttribute("aria-expanded", "false");
    });
  }

  function addMenu(
    label: string,
    icon: string,
    panel: HTMLElement
  ): void {
    const button = document.createElement("button");

    button.type = "button";
    button.className = "inpw-viewport-button";
    button.innerHTML = icon +
      `<span>${label}</span><small aria-hidden="true"></small>`;

    button.setAttribute("aria-expanded", "false");

    button.addEventListener("click", () => {
      const wasOpen = opened === panel;
      close();

      if (wasOpen) return;

      window.dispatchEvent(
        new Event("inpw-close-sentence-menu")
      );

      opened = panel;
      panel.classList.add("inpw-menu-open");

      const r = button.getBoundingClientRect();

      panel.style.setProperty(
        "--inpw-menu-top", `${r.bottom + 8}px`
      );

      panel.style.setProperty(
        "--inpw-menu-left",
        `${Math.max(8, Math.min(r.left,
          window.innerWidth - 238))}px`
      );

      button.setAttribute("aria-expanded", "true");
    });

    host.append(button);
  }

  addMenu("Inspect",
    `<svg viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="1.6">
      <path d="M3 16L16 3L21 8L8 21Z"/>
      <path d="M7 12L10 15M11 8L14 11M15 4L18 7"/>
    </svg>`, inspect);

  addMenu("View",
    `<svg viewBox="0 0 24 24" fill="none"
      stroke="currentColor" stroke-width="1.6">
      <path d="M2 12Q12 -2 22 12Q12 26 2 12Z"/>
      <circle cx="12" cy="12" r="3.5"/>
    </svg>`, view);

  document.body.append(host);

  function place(): void {
    const row = document.querySelector<HTMLElement>(
      "#sentence .sn-row"
    );

    if (getLayout() !== "pro" || !row) {
      host.hidden = true;
      close();
      return;
    }

    host.hidden = false;

    if (host.parentElement !== row.parentElement) {
      row.after(host);
    }

    host.style.removeProperty("top");
    host.style.removeProperty("left");
    host.style.removeProperty("width");
  }

  document.addEventListener("pointerdown", e => {
    const t = e.target as HTMLElement;

    if (!t.closest(
      "#inpw-viewport-menus, #left-col, #right-col"
    )) close();
  });

  window.addEventListener(
    "inpw-close-viewport-menu", close
  );

  window.addEventListener(
    "inpw-pen-wheel", close
  );

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") close();
  });

  let viewportSize = `${innerWidth}:${innerHeight}`;
  window.addEventListener("resize", () => {
    const next = `${innerWidth}:${innerHeight}`;
    if (next !== viewportSize) close();
    viewportSize = next;
    requestAnimationFrame(place);
  });

  window.addEventListener("inpw-layout", () => {
    close();
    requestAnimationFrame(place);
  });

  const observer = new ResizeObserver(place);
  const sentence = document.getElementById("sentence");

  if (sentence) observer.observe(sentence);

  place();
}
