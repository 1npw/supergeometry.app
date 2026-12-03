import { Capacitor } from "@capacitor/core";
import "./navigation.css";


export function initNavigation(): void {
  if (Capacitor.getPlatform() !== "android") return;

  const root = document.documentElement;
  const topbar = document.getElementById("topbar");
  const brand = topbar?.querySelector<HTMLElement>(".brand");

  if (!topbar || !brand) {
    console.warn("Inpw: Navigation elements not found");
    return;
  }

  if (document.getElementById("inpw-logo")) return;

  const logo = document.createElement("button");
  logo.id = "inpw-logo";
  logo.type = "button";
  logo.className = "inpw-logo";

  const image = document.createElement("img");
  image.src = "/inpw/inpw-logo-final.png";
  image.alt = "SuperGeometry";
  image.draggable = false;
  logo.appendChild(image);

  brand.after(logo);

  root.dataset.inpwNavigation = "true";

  let collapsed = true;

  function apply(): void {
    root.dataset.inpwNavCollapsed = String(collapsed);

    logo.setAttribute("aria-expanded", String(!collapsed));
    logo.setAttribute(
      "aria-label",
      collapsed ? "Show navigation" : "Hide navigation"
    );

    logo.title = collapsed
      ? "Show navigation"
      : "Hide navigation";

    if (collapsed) {
      for (const id of ["file-menu", "more-menu"]) {
        const menu = document.getElementById(id);
        if (menu) menu.hidden = true;
      }
    }

  }

  logo.addEventListener("click", () => {
    collapsed = !collapsed;
    apply();
  });

  function syncLayout(): void {
    const pro = root.dataset.inpwLayout === "pro";

    if (brand) brand.hidden = pro;
    logo.hidden = !pro;

    if (pro) {
      root.dataset.inpwNavigation = "true";
      apply();
    } else {
      delete root.dataset.inpwNavigation;
      delete root.dataset.inpwNavCollapsed;
    }
  }

  window.addEventListener("inpw-layout", syncLayout);
  syncLayout();
}


function addProjectManagerButton(): void {
  const logo = document.getElementById("inpw-logo");
  if (!logo) return;
  if (document.getElementById("inpw-project-manager-btn")) return;

  const button = document.createElement("button");
  button.id = "inpw-project-manager-btn";
  button.className = "text-btn";
  button.type = "button";
  button.textContent = "Projects";
  button.title = "Open Project Manager";

  button.addEventListener("click", () => {
    document.getElementById("m-open")?.click();
  });

  logo.after(button);
}

if (document.readyState === "loading") {
  document.addEventListener(
    "DOMContentLoaded", addProjectManagerButton
  );
} else {
  queueMicrotask(addProjectManagerButton);
}
