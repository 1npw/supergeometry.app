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

  const list = document.getElementById("history-list");
  if (!list) return;
  const details = document.createElement("button");
  details.id = "inpw-timeline-details";
  details.type = "button";
  details.textContent = "⋯";
  details.title = "Toggle detailed history controls";
  details.setAttribute("aria-label", details.title);
  head.append(details);
  const tip = document.createElement("div");
  tip.id = "inpw-timeline-tip";
  tip.hidden = true;
  history.append(tip);
  let detail = false;
  let previous = "";
  let wasOpen = false;
  let frame = 0;
  const follow = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (getLayout() === "pro" && history.classList.contains("open")) list.scrollLeft = list.scrollWidth;
    });
  };
  details.addEventListener("click", () => {
    detail = !detail;
    sync();
  });
  const showTip = (event: Event) => {
    if (getLayout() !== "pro" || detail) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    const name = target.closest<HTMLElement>(".history-name");
    if (!name?.dataset.inpwLabel) return;
    tip.textContent = name.dataset.inpwLabel;
    tip.hidden = false;
  };
  list.addEventListener("pointerover", showTip);
  list.addEventListener("focusin", showTip);
  list.addEventListener("pointerdown", showTip);
  list.addEventListener("pointerleave", () => { tip.hidden = true; });
  list.addEventListener("focusout", () => { tip.hidden = true; });
  new MutationObserver(() => {
    const next = list.dataset.inpwSteps ?? "";
    if (next !== previous) { previous = next; follow(); }
    tip.hidden = true;
  }).observe(list, { childList: true, attributes: true, attributeFilter: ["data-inpw-steps"] });

  const sync = () => {
    const pro = getLayout() === "pro";
    const open = history.classList.contains("open");

    history.toggleAttribute("data-inpw-compact", pro && !detail);
    details.hidden = !pro || !open;
    details.setAttribute("aria-pressed", String(detail));
    if (pro && open && !wasOpen) follow();
    wasOpen = pro && open;
    if (!wasOpen || detail) tip.hidden = true;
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
