import { initViewportMenus } from "./inpw/pro/viewportMenus";
import { initFloatingPanel } from "./inpw/pro/floatingPanel";
import { getLayout, initProLayout } from "./inpw/pro/layout";
import { initNavigation } from "./inpw/navigation";
import { initAppearance } from "./ui/appearance";
import { initInpwAbout } from "./inpw/about";
import "./style.css";
import { App } from "./app";
import { outerScrollbars } from "./ui/scrollbars";
import { installDebug } from "./debug";
import { keepPageSteady, keepPageWhole } from "./ui/steady";

// Update reloads with ?v=<time> so no stored copy is used; once loaded, the
// address is plain again (it's what people copy to share the app).
{
  const url = new URL(location.href);
  if (url.searchParams.has("v")) {
    url.searchParams.delete("v");
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
  }
}

// The page itself never scrolls (a phone pushing it along for a keyboard that does not come).
keepPageSteady();
// An iPhone's home-screen app laid out shorter than its screen: the picture still goes to the bottom.
keepPageWhole();

// Scroll bars outside the windows, only while scrolling.
outerScrollbars();

const app = new App(document.getElementById("view") as HTMLCanvasElement);
// Handy for debugging from the console.
(window as unknown as { supergeometry: App }).supergeometry = app;
// And sg: read and work the app from the console (sg.help()).
installDebug(app);

initAppearance();
initInpwAbout();
initNavigation();

import "./inpw/pro/layout.css";

initProLayout();

// Fresh Pro launch: close native drawers via their existing controls.
if (getLayout() === "pro") {
  if (document.getElementById("history")?.classList.contains("open")) document.getElementById("history-close")?.click();
}

initFloatingPanel();

import "./inpw/pro/ribbon.css";

import "./inpw/pro/history.css";

initViewportMenus();

import "./inpw/pro/dropdowns.css";

import { initTimeline } from "./inpw/pro/timeline";
initTimeline();


import { initPenMode } from "./inpw/pen/penMode";
initPenMode();

import { initSplash } from "./inpw/splash";
initSplash();

import "./inpw/pro/toolbar.css";
