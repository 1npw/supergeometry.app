export function initTimeline(): void {
  const dock = document.getElementById("undo-dock");
  const history = document.getElementById("history");

  if (!dock || !history) return;
  if (document.getElementById("inpw-timeline-btn")) return;

  const button = document.createElement("button");
  button.id = "inpw-timeline-btn";
  button.className = "dock-btn";
  button.type = "button";
  button.setAttribute("aria-label", "Toggle timeline");

  button.innerHTML = `
    <svg viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      stroke-linejoin="round">
      <rect x="3" y="5" width="18" height="14" rx="2"/>
      <path d="M3 11h18M8 14v2M12 14v2M16 14v2"/>
    </svg>`;

  dock.append(button);

  const sync = () => {
    const open = history.classList.contains("open");
    button.classList.toggle("on", open);
    button.setAttribute("aria-expanded", String(open));
    button.title = open ? "Collapse timeline" : "Show timeline";
  };

  button.addEventListener("click", () => {
    document.getElementById("history-btn")?.click();
    sync();
  });

  new MutationObserver(sync).observe(history, {
    attributes: true,
    attributeFilter: ["class"]
  });

  sync();
}
