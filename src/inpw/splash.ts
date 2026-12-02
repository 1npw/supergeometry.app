
import "./splash.css";

export function initSplash(): void {
  if (document.documentElement.dataset.nativeAndroid !== "true") return;

  const splash = document.createElement("div");
  splash.id = "inpw-splash";
  splash.setAttribute("role", "status");
  splash.setAttribute("aria-label", "Starting SuperGeometry");

  const logo = document.createElement("img");
  logo.alt = "SuperGeometry";
  logo.draggable = false;

  splash.append(logo);
  document.body.append(splash);

  const started = performance.now();
  let closing = false;

  const finish = () => {
    if (closing) return;
    closing = true;

    const remaining = Math.max(
      0, 2520 - (performance.now() - started)
    );

    window.setTimeout(() => {
      splash.classList.add("inpw-splash-exit");
      window.setTimeout(() => splash.remove(), 300);
    }, remaining);
  };

  window.addEventListener("inpw-startup-ready", finish, {
    once: true
  });

  logo.addEventListener("error", finish, { once: true });
  logo.src = "./inpw/startup.webp";

  // Never leave the application trapped behind the splash.
  window.setTimeout(finish, 8000);
}
