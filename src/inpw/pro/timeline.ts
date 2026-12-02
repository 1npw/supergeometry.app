import { getLayout } from "./layout";
import "./timeline.css";

export function initTimeline(): void {
  const dock = document.getElementById("undo-dock");
  const history = document.getElementById("history");
  const head = history?.querySelector(".history-head");

  if (!dock || !history || !head) return;
  if (document.getElementById("inpw-timeline-btn")) return;

  // Remember the original dock position.
  const anchor = document.createComment("undo-dock-home");
  dock.before(anchor);

  const button = document.createElement("button");
  button.id = "inpw-timeline-btn";
  button.className = "dock-btn";
  button.type = "button";
  button.setAttribute("aria-label", "Toggle timeline");
  button.setAttribute("aria-controls", "history-list");

  const sync = () => {
    const pro = getLayout() === "pro";
    const open = history.classList.contains("open");

    if (pro) {
      if (dock.parentElement !== head) {
        head.prepend(dock);
      }

      if (button.parentElement !== head) {
        head.append(button);
      }
    } else {
      anchor.after(dock);
      dock.append(button);
    }

    button.classList.toggle("on", open);
    button.setAttribute("aria-expanded", String(open));
    button.title = open
      ? "Collapse timeline"
      : "Expand timeline";

    button.innerHTML = `
      <svg viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.8"
        stroke-linecap="round"
        stroke-linejoin="round">
        <path d="${open
          ? "M6 9l6 6 6-6"
          : "M6 15l6-6 6 6"}"/>
      </svg>`;
  };

  button.addEventListener("click", () => {
    document.getElementById("history-btn")?.click();
    sync();
  });

  new MutationObserver(sync).observe(history, {
    attributes: true,
    attributeFilter: ["class"]
  });

  window.addEventListener("inpw-layout", sync);

  sync();
}
