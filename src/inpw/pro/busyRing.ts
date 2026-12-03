import "./busyRing.css";

/** Presentation only: native busy visibility and Stop handler remain authoritative. */
export function installBusyRing(busy: HTMLElement): void {
  const ring = document.createElement("button");
  ring.type = "button";
  ring.className = "inpw-busy-ring";
  ring.setAttribute("aria-label", "Geometry processing — show cancellation controls");
  ring.setAttribute("aria-expanded", "false");
  ring.innerHTML = '<span aria-hidden="true"></span>';
  busy.append(ring);
  const close = () => {
    delete busy.dataset.inpwStopOpen;
    ring.setAttribute("aria-expanded", "false");
  };
  ring.addEventListener("click", () => {
    if (busy.dataset.inpwStopOpen) close();
    else {
      busy.dataset.inpwStopOpen = "true";
      ring.setAttribute("aria-expanded", "true");
    }
  });
  new MutationObserver(() => { if (busy.hidden) close(); })
    .observe(busy, { attributes: true, attributeFilter: ["hidden"] });
  window.addEventListener("inpw-layout", close);
}
