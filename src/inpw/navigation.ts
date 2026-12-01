import { Capacitor } from "@capacitor/core";
import "./navigation.css";

const KEY = "inpw.navigation.collapsed";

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
  image.src = "icon.svg";
  image.alt = "SuperGeometry";
  image.draggable = false;
  logo.appendChild(image);

  brand.replaceWith(logo);

  root.dataset.inpwNavigation = "true";

  let collapsed = false;

  try {
    collapsed = localStorage.getItem(KEY) === "true";
  } catch {}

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

    try {
      localStorage.setItem(KEY, String(collapsed));
    } catch {}
  }

  logo.addEventListener("click", () => {
    collapsed = !collapsed;
    apply();
  });

  apply();
}
