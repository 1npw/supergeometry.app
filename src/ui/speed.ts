// More > Speed readout: how the app is running on this device, in numbers - to look at while working, and to copy
// and send when something feels slow ("it feels slower" says nothing about where; "9 frames a second with 40 000
// edge pieces" does). A small card that stays up until it is closed. Nothing is measured while it is closed, and
// nothing leaves the device: Copy puts the lines on the clipboard, for you to paste where you choose.
//
// It also has the one switch that changes how the model is drawn, to try on a slow device: Thick edges.

import type { RegenResult } from "../kernel/protocol";
import type { BodyMesh } from "../kernel/protocol";
import { settings } from "../settings";

interface Host {
  view: { bodyList: BodyMesh[]; refreshBodies(): void };
  result: RegenResult | null;
  ui: { toast(text: string): void };
}

let box: HTMLDivElement | null = null;
let frame = 0;

const row = (name: string): [HTMLDivElement, HTMLElement] => {
  const d = document.createElement("div");
  d.className = "speed-row";
  const v = document.createElement("b");
  d.append(Object.assign(document.createElement("span"), { textContent: name }), v);
  return [d, v];
};
const count = (n: number) => n.toLocaleString("en-US");

/** Shown, or put away if it is up. */
export function toggleSpeed(app: Host, version: string): void {
  if (box) {
    cancelAnimationFrame(frame);
    box.remove();
    box = null;
    return;
  }
  box = document.createElement("div");
  box.className = "speed-readout";
  const head = document.createElement("div");
  head.className = "speed-head";
  const close = Object.assign(document.createElement("button"), { textContent: "×", title: "Close" });
  close.setAttribute("aria-label", "Close the speed readout");
  close.addEventListener("click", () => toggleSpeed(app, version));
  head.append(Object.assign(document.createElement("span"), { textContent: "Speed readout" }), close);
  const [rFps, vFps] = row("Screen");
  const [rGap, vGap] = row("Longest wait for a frame");
  const [rBuild, vBuild] = row("Last build");
  const [rModel, vModel] = row("Model");
  const [rEdges, vEdges] = row("Edge pieces");
  const [rMem, vMem] = row("Engine memory");
  const [rDev, vDev] = row("Screen size");
  // Thick edges: the one thing in how the model is drawn that a slow graphics chip may feel.
  const thick = document.createElement("button");
  thick.className = "menu-toggle speed-switch";
  thick.setAttribute("role", "switch");
  thick.innerHTML = 'Thick edges <span class="switch"></span>';
  const paint = () => {
    const on = settings.value.thickEdges;
    thick.classList.toggle("on", on);
    thick.setAttribute("aria-checked", String(on));
  };
  paint();
  thick.addEventListener("click", () => {
    settings.set("thickEdges", !settings.value.thickEdges);
    paint();
    app.view.refreshBodies();
  });
  const copy = Object.assign(document.createElement("button"), { className: "speed-copy", textContent: "Copy these numbers" });
  const lines = (): string =>
    [`superGeometry ${version}`, ...[rFps, rGap, rBuild, rModel, rEdges, rMem, rDev].map((r) => `${r.firstChild!.textContent}: ${r.lastChild!.textContent}`), `Thick edges: ${settings.value.thickEdges ? "on" : "off"}`].join("\n");
  copy.addEventListener("click", () => {
    void navigator.clipboard
      ?.writeText(lines())
      .then(() => app.ui.toast("Copied - paste it where you report it"))
      .catch(() => app.ui.toast("Could not copy here - a screenshot of the card does as well"));
  });
  box.append(head, rFps, rGap, rBuild, rModel, rEdges, rMem, rDev, thick, copy);
  document.body.append(box);

  // Frames counted as they come; the numbers on the card change twice a second (not each frame: that would be work
  // of its own, and unreadable).
  let frames = 0;
  let worst = 0;
  let last = performance.now();
  let since = last;
  const tick = (now: number) => {
    if (!box) return;
    frames++;
    worst = Math.max(worst, now - last);
    last = now;
    if (now - since >= 500) {
      vFps.textContent = `${Math.round((frames * 1000) / (now - since))} frames / s`;
      vGap.textContent = `${Math.round(worst)} ms`;
      frames = 0;
      worst = 0;
      since = now;
      const r = app.result;
      vBuild.textContent = r ? `${count(Math.round(r.ms))} ms${r.fromNothing ? " (every step)" : ""}` : "none yet";
      const bodies = app.view.bodyList;
      let tris = 0;
      let edges = 0;
      for (const m of bodies) {
        tris += m.indices.length / 3;
        edges += m.edgePositions.length / 6;
      }
      vModel.textContent = `${bodies.length} ${bodies.length === 1 ? "body" : "bodies"}, ${count(Math.round(tris))} triangles`;
      vEdges.textContent = count(Math.round(edges));
      vMem.textContent = r?.memoryMB !== undefined ? `${Math.round(r.memoryMB)} MB` : "not known yet";
      vDev.textContent = `${window.innerWidth} × ${window.innerHeight}, ×${+(window.devicePixelRatio || 1).toFixed(2)}`;
    }
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}
