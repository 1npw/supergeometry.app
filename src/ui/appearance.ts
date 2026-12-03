import "../inpw/theme/compatibility.css";
import {
  getSplashMode,
  setSplashMode,
  initSplash,
  type SplashMode
} from "../inpw/splash";
import {
  getLayout,
  setLayout
} from "../inpw/pro/layout";
import { Capacitor } from "@capacitor/core";
import { pickColor } from "./colorPicker";

type Palette = {
  bg: string;
  chrome: string;
  text: string;
  muted: string;
  accent: string;
  line: string;
  cubeFace: string;
  cubeEdge: string;
  cubeText: string;
};

type Preset =
  | "original"
  | "light"
  | "dark"
  | "graphite"
  | "midnight"
  | "nord"
  | "amoled"
  | "blueprint"
  | "warm"
  | "custom";

function themeKey(): string {
  return getLayout() === "pro"
    ? "inpw.appearance.pro.v1"
    : "sg.appearance.v1";
}

const ORIGINAL: Palette = {
  bg: "#2b2d31",
  chrome: "#1f2125",
  text: "#e8e9ec",
  muted: "#9a9ea6",
  accent: "#3d8bff",
  line: "#45474c",
  cubeFace: "#454a54",
  cubeEdge: "#3a3e46",
  cubeText: "#e8e9ec"
};

const LIGHT: Palette = {
  bg: "#e3e8ee",
  chrome: "#f8f9fb",
  text: "#253342",
  muted: "#637184",
  accent: "#2878cf",
  line: "#c4cdd6",
  cubeFace: "#e3e8ee",
  cubeEdge: "#aab5c2",
  cubeText: "#253342"
};

const DARK: Palette = {
  bg: "#181c22",
  chrome: "#242a33",
  text: "#edf0f5",
  muted: "#a1adbc",
  accent: "#64a8ff",
  line: "#3c4654",
  cubeFace: "#343d49",
  cubeEdge: "#242a33",
  cubeText: "#edf0f5"
};

const GRAPHITE: Palette = {
  bg: "#252525",
  chrome: "#181818",
  text: "#ededed",
  muted: "#a0a0a0",
  accent: "#a4b2c4",
  line: "#414141",
  cubeFace: "#444444",
  cubeEdge: "#292929",
  cubeText: "#ededed"
};

const MIDNIGHT: Palette = {
  bg: "#141c2c",
  chrome: "#101624",
  text: "#dce8f5",
  muted: "#8497b0",
  accent: "#36b9e8",
  line: "#293950",
  cubeFace: "#263b53",
  cubeEdge: "#142335",
  cubeText: "#dce8f5"
};

const NORD: Palette = {
  bg: "#3b4252",
  chrome: "#2e3440",
  text: "#eceff4",
  muted: "#a5b1c2",
  accent: "#88c0d0",
  line: "#4c566a",
  cubeFace: "#4c566a",
  cubeEdge: "#2e3440",
  cubeText: "#eceff4"
};

const AMOLED: Palette = {
  bg: "#080808",
  chrome: "#000000",
  text: "#eeeeee",
  muted: "#999999",
  accent: "#a78bfa",
  line: "#292929",
  cubeFace: "#202020",
  cubeEdge: "#080808",
  cubeText: "#eeeeee"
};

const BLUEPRINT: Palette = {
  bg: "#17365a",
  chrome: "#102640",
  text: "#e1efff",
  muted: "#9dbbd8",
  accent: "#62c8ff",
  line: "#355b80",
  cubeFace: "#285581",
  cubeEdge: "#102640",
  cubeText: "#e1efff"
};

const WARM: Palette = {
  bg: "#322c28",
  chrome: "#24201d",
  text: "#eee2d6",
  muted: "#b7a598",
  accent: "#dc9a61",
  line: "#51443a",
  cubeFace: "#584638",
  cubeEdge: "#32271f",
  cubeText: "#eee2d6"
};


const PRESETS = {
  original: ORIGINAL,
  light: LIGHT,
  dark: DARK,
  graphite: GRAPHITE,
  midnight: MIDNIGHT,
  nord: NORD,
  amoled: AMOLED,
  blueprint: BLUEPRINT,
  warm: WARM
};

const PRESET_NAMES: Record<
  keyof typeof PRESETS, string
> = {
  original: "Super Original",
  light: "Studio Light",
  dark: "Dark",
  graphite: "Graphite",
  midnight: "Midnight",
  nord: "Nord",
  amoled: "AMOLED",
  blueprint: "Blueprint",
  warm: "Warm Studio"
};


let preset: Preset = "original";
let palette: Palette = { ...ORIGINAL };


function loadTheme(): void {
  preset = getLayout() === "pro" ? "light" : "original";
  palette = { ...PRESETS[preset] };

try {
  const saved = JSON.parse(
    localStorage.getItem(themeKey()) || "null"
  );
  if (saved && saved.palette &&
      (saved.preset === "custom" || Object.prototype.hasOwnProperty.call(PRESETS, saved.preset))) {
    preset = saved.preset;
    for (const key of Object.keys(ORIGINAL) as (keyof Palette)[]) {
      if (/^#[0-9a-f]{6}$/i.test(saved.palette[key])) {
        palette[key] = saved.palette[key];
      }
    }
  }
} catch {}
}

loadTheme();

function rgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function apply(): void {
  const root = document.documentElement;

  const variables = {
    "--bg": palette.bg,
    "--chrome": rgba(palette.chrome, 0.94),
    "--chrome-solid": palette.chrome,
    "--text": palette.text,
    "--muted": palette.muted,
    "--accent": palette.accent,
    "--accent-soft": rgba(palette.accent, 0.18),
    "--line": palette.line,
    "--surface": `color-mix(in srgb, ${palette.chrome} 88%, ${palette.text})`,
    "--input-bg": `color-mix(in srgb, ${palette.chrome} 94%, ${palette.text})`,
    "--hover": rgba(palette.text, 0.08),
    "--pressed": rgba(palette.text, 0.15),
    "--accent-text": `color-mix(in srgb, ${palette.accent} 70%, ${palette.text})`,
    "--scrollbar": rgba(palette.text, 0.35)
  };

  for (const [key, value] of Object.entries(variables)) {
    if (preset === "original") {
      root.style.removeProperty(key);
    } else {
      root.style.setProperty(key, value);
    }
  }

  if (preset === "original") {
    root.style.removeProperty("color-scheme");
    delete root.dataset.appearance;
  } else {
    const n = parseInt(palette.chrome.slice(1), 16);
    const brightness =
      0.299 * (n >> 16) +
      0.587 * ((n >> 8) & 255) +
      0.114 * (n & 255);

    root.style.colorScheme =
      brightness > 150 ? "light" : "dark";

    root.dataset.appearance = "custom";
  }

  window.dispatchEvent(
    new CustomEvent("sg-appearance", {
      detail: { ...palette }
    })
  );
}

function save(): void {
  try {
    localStorage.setItem(
      themeKey(),
      JSON.stringify({ preset, palette })
    );
  } catch {}
}

export function viewportColor(): string {
  return palette.bg;
}

function button(
  text: string,
  action: () => void
): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "sg-appearance-button";
  b.textContent = text;
  b.onclick = action;
  return b;
}

export function openAppearance(): void {
  if (document.getElementById("sg-appearance")) return;

  const back = document.createElement("div");
  back.id = "sg-appearance";
  back.className = "dialog-back";

  const box = document.createElement("div");
  box.className = "dialog sg-appearance-dialog";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-label", "Appearance");

  function close(): void {
    back.remove();
  }

  function render(): void {
    box.replaceChildren();

    const title = document.createElement("div");
    title.className = "panel-title";
    title.textContent = "Appearance";

    const layout = document.createElement("div");
    layout.className = "sg-appearance-label";
    layout.textContent = "Workspace layout";

    const selector = document.createElement("div");
    selector.className = "inpw-layout-selector";

    for (const mode of ["super", "pro"] as const) {
      const b = button(
        mode === "super" ? "Super Layout" : "Super Inpw",
        () => {
          save();
          setLayout(mode);
          loadTheme();
          apply();
          render();
        }
      );

      b.classList.toggle("active", getLayout() === mode);
      selector.append(b);
    }

    box.append(title, layout, selector);

    if (Capacitor.getPlatform() === "android") {
      const splashTitle = document.createElement("div");
      splashTitle.className = "sg-appearance-label";
      splashTitle.textContent = "Startup animation";

      const splashOptions = document.createElement("div");
      splashOptions.className = "inpw-splash-options";

      const options: [SplashMode, string, string][] = [
        ["always", "Super Splash", "Full introduction every launch"],
        ["first", "First launch only", "Full introduction once"],
        ["classic", "Classic", "Original animated logo"],
        ["off", "Disabled", "Skip startup animation"]
      ];

      for (const [mode, name, description] of options) {
        const b = button(name, () => {
          setSplashMode(mode);
          render();
        });

        b.classList.toggle("active", getSplashMode() === mode);
        b.setAttribute(
          "aria-pressed",
          String(getSplashMode() === mode)
        );

        const detail = document.createElement("small");
        detail.textContent = description;
        b.append(detail);
        splashOptions.append(b);
      }

      const replay = button("Replay Super Splash", () => {
        close();
        initSplash(true);
      });

      replay.classList.add("inpw-splash-replay");

      box.append(splashTitle, splashOptions, replay);
    }

    const themeTitle = document.createElement("div");
    themeTitle.className = "sg-appearance-label";
    themeTitle.textContent = getLayout() === "pro"
      ? "Super Inpw Theme"
      : "Super Theme";

    box.append(themeTitle);

    const presets = document.createElement("div");
    presets.className = "sg-appearance-presets sg-theme-grid";

    for (const id of Object.keys(PRESETS) as (keyof typeof PRESETS)[]) {
      const b = button(
        PRESET_NAMES[id],
        () => {
          preset = id;
          palette = { ...PRESETS[id] };
          apply();
          save();
          render();
        }
      );

      b.classList.toggle("active", preset === id);
      presets.append(b);
    }

    box.append(presets);

    const labels: Record<keyof Palette, string> = {
      bg: "Viewport background",
      chrome: "Panels and toolbars",
      text: "Main text",
      muted: "Secondary text",
      accent: "Accent color",
      line: "Borders",
      cubeFace: "Navigation cube faces",
      cubeEdge: "Navigation cube edges",
      cubeText: "Navigation cube text"
    };

    for (const key of Object.keys(labels) as (keyof Palette)[]) {
      const row = document.createElement("div");
      row.className = "sg-appearance-row";

      const label = document.createElement("span");
      label.textContent = labels[key];

      const swatch = button(palette[key], () => {
        const before = { ...palette };
        const oldPreset = preset;

        back.hidden = true;
        back.style.display = "none";

        void pickColor(labels[key], palette[key], hex => {
          preset = "custom";
          palette[key] = hex;
          apply();
        }).then(result => {
          if (result === null) {
            palette = before;
            preset = oldPreset;
          } else {
            palette[key] = result;
            preset = "custom";
          }

          apply();
          save();
          back.hidden = false;
          back.style.display = "";
          render();
        });
      });

      const color = document.createElement("span");
      color.className = "sg-appearance-swatch";
      color.style.background = palette[key];
      swatch.prepend(color);

      row.append(label, swatch);
      box.append(row);
    }

    const actions = document.createElement("div");
    actions.className = "sg-appearance-presets";

    actions.append(
      button("Reset", () => {
        preset = getLayout() === "pro" ? "light" : "original";
        palette = { ...PRESETS[preset] };
        apply();
        save();
        render();
      }),
      button("Done", close)
    );

    box.append(actions);
  }

  back.addEventListener("pointerdown", e => {
    if (e.target === back) close();
  });

  back.append(box);
  document.body.append(back);
  render();
}

export function initAppearance(): void {
  if (Capacitor.getPlatform() === "android") {
    document.documentElement.dataset.nativeAndroid = "true";
  }

  apply();

  document.getElementById("m-appearance")
    ?.addEventListener("click", () => {
      const menu = document.getElementById("more-menu");
      if (menu) menu.hidden = true;
      openAppearance();
    });
}


export function cubeAppearance() {
  return {
    original: preset === "original",
    face: palette.cubeFace,
    edge: palette.cubeEdge,
    text: palette.cubeText,
    accent: palette.accent
  };
}
