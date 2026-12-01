import { pickColor } from "./colorPicker";

type Palette = {
  bg: string;
  chrome: string;
  text: string;
  muted: string;
  accent: string;
  line: string;
};

type Preset = "original" | "light" | "dark" | "custom";

const KEY = "sg.appearance.v1";

const ORIGINAL: Palette = {
  bg: "#2b2d31",
  chrome: "#1f2125",
  text: "#e8e9ec",
  muted: "#9a9ea6",
  accent: "#3d8bff",
  line: "#45474c"
};

const LIGHT: Palette = {
  bg: "#dce2e9",
  chrome: "#f7f8fa",
  text: "#253342",
  muted: "#637184",
  accent: "#2878cf",
  line: "#c4cdd6"
};

const DARK: Palette = {
  bg: "#181c22",
  chrome: "#242a33",
  text: "#edf0f5",
  muted: "#a1adbc",
  accent: "#64a8ff",
  line: "#3c4654"
};

const PRESETS = {
  original: ORIGINAL,
  light: LIGHT,
  dark: DARK
};

let preset: Preset = "original";
let palette: Palette = { ...ORIGINAL };

try {
  const saved = JSON.parse(
    localStorage.getItem(KEY) || "null"
  );
  if (saved && saved.palette &&
      ["original", "light", "dark", "custom"]
        .includes(saved.preset)) {
    preset = saved.preset;
    for (const key of Object.keys(ORIGINAL) as (keyof Palette)[]) {
      if (/^#[0-9a-f]{6}$/i.test(saved.palette[key])) {
        palette[key] = saved.palette[key];
      }
    }
  }
} catch {}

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
    "--line": palette.line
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
      KEY,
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
    layout.textContent = "Super Theme · Original layout";

    box.append(title, layout);

    const presets = document.createElement("div");
    presets.className = "sg-appearance-presets";

    for (const id of ["original", "light", "dark"] as const) {
      const b = button(
        id.charAt(0).toUpperCase() + id.slice(1),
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
      line: "Borders"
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
        preset = "original";
        palette = { ...ORIGINAL };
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
  apply();

  document.getElementById("m-appearance")
    ?.addEventListener("click", () => {
      const menu = document.getElementById("more-menu");
      if (menu) menu.hidden = true;
      openAppearance();
    });
}
