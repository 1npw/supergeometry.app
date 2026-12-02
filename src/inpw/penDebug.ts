export function initPenDebug(): void {
  const badge = document.createElement("div");

  Object.assign(badge.style, {
    position: "fixed",
    bottom: "100px",
    right: "12px",
    padding: "8px 12px",
    background: "var(--chrome-solid)",
    color: "var(--text)",
    border: "1px solid var(--line)",
    borderRadius: "8px",
    fontSize: "12px",
    fontFamily: "monospace",
    zIndex: "9999",
    pointerEvents: "none"
  });

  badge.hidden = true;
  document.body.append(badge);

  let timer: ReturnType<typeof setTimeout>;

  const report = (e: PointerEvent) => {
    if (e.pointerType !== "pen") return;

    badge.hidden = false;

    badge.textContent =
      `${e.type} | button: ${e.button}` +
      ` | buttons: ${e.buttons}` +
      ` | pressure: ${e.pressure.toFixed(2)}`;

    clearTimeout(timer);

    timer = setTimeout(() => {
      badge.hidden = true;
    }, 2500);
  };

  for (const event of [
    "pointerdown",
    "pointermove",
    "pointerup",
    "pointercancel"
  ]) {
    document.addEventListener(event, report as EventListener, true);
  }
}
