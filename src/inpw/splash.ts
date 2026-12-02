import packageInfo from "../../package.json";
import "./splash.css";

const SEEN_KEY = "inpw.superSplash.seen.v1";
const MODE_KEY = "inpw.superSplash.mode.v1";

export type SplashMode =
  | "always"
  | "first"
  | "classic"
  | "off";

export function getSplashMode(): SplashMode {
  try {
    const mode = localStorage.getItem(MODE_KEY);
    if (
      mode === "always" ||
      mode === "first" ||
      mode === "classic" ||
      mode === "off"
    ) return mode;
  } catch {}

  return "always";
}

export function setSplashMode(mode: SplashMode): void {
  try {
    localStorage.setItem(MODE_KEY, mode);
  } catch {}
}

export function initSplash(replay = false): void {
  if (document.documentElement.dataset.nativeAndroid !== "true") return;
  if (document.getElementById("inpw-splash")) return;

  const mode = getSplashMode();

  if (!replay && mode === "off") return;

  let extended = replay || mode === "always";

  if (!replay && mode === "first") {
    try {
      extended = localStorage.getItem(SEEN_KEY) !== "true";
    } catch {
      extended = true;
    }
  }

  const splash = document.createElement("div");
  splash.id = "inpw-splash";
  splash.setAttribute("role", "status");
  splash.setAttribute("aria-label", "Starting SuperGeometry");

  if (extended) splash.classList.add("super-splash");

  const content = document.createElement("div");
  content.className = "inpw-splash-content";

  const logo = document.createElement("img");
  logo.alt = "SuperGeometry";
  logo.draggable = false;
  content.append(logo);

  if (extended) {
    const message = document.createElement("div");
    message.className = "inpw-splash-message";

    message.innerHTML = `
      <div class="inpw-splash-freedom">
        Your creativity. Your tools. Your freedom.
      </div>

      <div class="inpw-splash-community">
        Made by people, for people, with people.
        <span>Let's build something beautiful together.</span>
      </div>

      <div class="inpw-splash-credit">
        Built upon the incredible work of SuperGeometry.
        <span>Extended with gratitude by Inpw.</span>
        <small>FREE · OPEN SOURCE · COMMUNITY DRIVEN</small>
      </div>
    `;

    content.append(message);
  }

  splash.append(content);

  const version = document.createElement("div");
  version.className = "inpw-splash-version";
  version.textContent = `v${packageInfo.version}`;
  splash.append(version);
  document.body.append(splash);

  const started = performance.now();
  const duration = extended ? 6000 : 2520;

  let ready = replay;
  let closing = false;
  let skipped = false;
  let timer = 0;
  let watchdog = 0;

  const close = () => {
    if (closing) return;
    closing = true;

    window.clearTimeout(timer);
    window.clearTimeout(watchdog);
    window.removeEventListener("inpw-startup-ready", onReady);

    if (extended) {
      try {
        localStorage.setItem(SEEN_KEY, "true");
      } catch {}
    }

    splash.classList.add("inpw-splash-exit");
    window.setTimeout(() => splash.remove(), 300);
  };

  const finish = () => {
    if (closing || !ready) return;

    window.clearTimeout(timer);

    const remaining = skipped
      ? 0
      : Math.max(0, duration - (performance.now() - started));

    timer = window.setTimeout(close, remaining);
  };

  const onReady = () => {
    ready = true;
    finish();
  };

  window.addEventListener("inpw-startup-ready", onReady, {
    once: true
  });

  if (extended) {
    const skip = document.createElement("button");
    skip.className = "inpw-splash-skip";
    skip.textContent = "Skip";
    skip.setAttribute("aria-label", "Skip introduction");

    const skipIntro = () => {
      skipped = true;
      finish();
    };

    skip.addEventListener("click", skipIntro);
    splash.addEventListener("click", skipIntro);
    splash.append(skip);
  }

  logo.addEventListener("error", () => {
    logo.hidden = true;
    skipped = true;
    finish();
  }, { once: true });

  logo.src = "./inpw/startup.webp";

  // Never trap the user behind the startup screen.
  watchdog = window.setTimeout(close, 8000);

  if (replay) finish();
}
