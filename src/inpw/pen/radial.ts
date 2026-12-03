export interface RadialItem {
  label: string;
  detail?: string;
  active?: boolean;
  pending?: boolean;
  icon?: string;
  glyph?: string;
  disabled?: boolean;
  action?: () => void;
  children?: RadialItem[];
}

let overlay: HTMLElement | null = null;

export function closeRadial(): void {
  overlay?.remove();
  overlay = null;
}

export function openRadial(
  x: number,
  y: number,
  items: RadialItem[]
): void {
  if (overlay) {
    closeRadial();
    return;
  }

  if (!items.length) return;

  const back = document.createElement("div");
  back.className = "inpw-radial-back";

  const wheel = document.createElement("div");
  wheel.className = "inpw-radial-wheel";

  back.append(wheel);
  document.body.append(back);

  overlay = back;

  back.addEventListener("pointerdown", e => {
    e.stopPropagation();
    if (e.target === back) closeRadial();
  });

  back.addEventListener("pointerup", e => {
    e.stopPropagation();
  });

  back.addEventListener("contextmenu", e => {
    e.preventDefault();
  });

  const levels: RadialItem[][] = [];

  function draw(entries: RadialItem[]): void {
    wheel.replaceChildren();

    const size = Math.min(
      360,
      window.innerWidth - 24,
      window.innerHeight - 24
    );

    const radius = size * 0.36;

    wheel.style.width = `${size}px`;
    wheel.style.height = `${size}px`;

    wheel.style.left = `${Math.max(
      size / 2 + 12,
      Math.min(x, innerWidth - size / 2 - 12)
    )}px`;

    wheel.style.top = `${Math.max(
      size / 2 + 12,
      Math.min(y, innerHeight - size / 2 - 12)
    )}px`;

    const capacity = size < 300 ? 5 : 8;
    const visible = entries.length > capacity
      ? [
          ...entries.slice(0, capacity - 1),
          {
            label: "More",

            children: entries.slice(capacity - 1)
          }
        ]
      : entries;

    const spacing = 2 * radius * Math.sin(
      Math.PI / Math.max(visible.length, 2)
    );

    const buttonSize = Math.min(
      72,
      Math.floor(spacing - 8),
      Math.floor(size * 0.23)
    );

    wheel.style.setProperty(
      "--inpw-radial-button-size",
      `${buttonSize}px`
    );

    visible.forEach((item, i) => {
      const angle =
        i * Math.PI * 2 / visible.length - Math.PI / 2;

      const button = document.createElement("button");

      button.type = "button";
      button.className = "inpw-radial-item";

      button.style.left =
        `${size / 2 + Math.cos(angle) * radius}px`;

      button.style.top =
        `${size / 2 + Math.sin(angle) * radius}px`;

      button.disabled = !!item.disabled;
      button.classList.toggle("on", !!item.active);
      button.classList.toggle("pending", !!item.pending);

      button.title = item.label || "Contextual control";

      {
        const icon = document.createElement("span");
        icon.className = "inpw-radial-icon";
        if (item.glyph) {
          icon.textContent = item.glyph;
        } else if (item.icon) {
          icon.innerHTML = item.icon;
        } else {
          const name = item.label.toLowerCase();

          const path =
            /done|apply|finish|confirm/.test(name)
              ? '<path d="m5 12 4 4L19 6"/>'
            : /cancel|exit|close/.test(name)
              ? '<path d="m6 6 12 12M18 6 6 18"/>'
            : /copy|duplicate/.test(name)
              ? '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>'
            : /rotate|angle/.test(name)
              ? '<path d="M4 11a8 8 0 1 1 3 7M4 4v7h7"/>'
            : /link/.test(name)
              ? '<path d="m10 8 3-3a4 4 0 0 1 6 6l-3 3M14 16l-3 3a4 4 0 0 1-6-6l3-3M9 15l6-6"/>'
            : /more/.test(name)
              ? '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'
            : item.detail
              ? '<path d="M4 7h16M4 12h16M4 17h16"/><circle cx="8" cy="7" r="2"/><circle cx="16" cy="12" r="2"/>'
            : '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><circle cx="12" cy="12" r="2"/>';

          icon.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
        }
        button.append(icon);
      }

      const label = document.createElement("span");
      label.textContent = item.label || "Control";
      label.className = "inpw-radial-label";
      button.append(label);

      if (item.detail) {
        const detail = document.createElement("span");
        detail.className = "inpw-radial-detail";
        detail.textContent = item.detail;
        button.append(detail);
      }

      button.addEventListener("click", () => {
        if (item.children?.length) {
          levels.push(entries);
          draw(item.children);
          return;
        }

        closeRadial();
        item.action?.();
      });

      wheel.append(button);
    });

    const center = document.createElement("button");

    center.type = "button";
    center.className = "inpw-radial-center";
    center.textContent = levels.length ? "←" : "×";

    center.title = levels.length ? "Back" : "Close";

    center.addEventListener("click", () => {
      const previous = levels.pop();

      if (previous) draw(previous);
      else closeRadial();
    });

    wheel.append(center);
  }

  draw(items);
}

window.addEventListener("inpw-pen-close", closeRadial);
window.addEventListener("resize", closeRadial);

window.addEventListener("keydown", e => { if (e.key === "Escape") closeRadial(); });
