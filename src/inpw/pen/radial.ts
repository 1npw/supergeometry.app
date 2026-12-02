export interface RadialItem {
  label: string;
  icon?: string;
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

    const radius = size * 0.35;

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

    const visible = entries.length > 10
      ? [
          ...entries.slice(0, 9),
          {
            label: "More",
            children: entries.slice(9)
          }
        ]
      : entries;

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

      if (item.icon) {
        const icon = document.createElement("span");
        icon.className = "inpw-radial-icon";
        icon.innerHTML = item.icon;
        button.append(icon);
      }

      const label = document.createElement("span");
      label.textContent = item.label;
      button.append(label);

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
