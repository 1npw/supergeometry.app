import "./about.css";
import { Capacitor } from "@capacitor/core";
import { initSplash } from "./splash";
import packageInfo from "../../package.json";

export function openInpwAbout(): void {
  if (document.getElementById("inpw-about")) return;

  const back = document.createElement("div");
  back.id = "inpw-about";
  back.className = "dialog-back";

  const box = document.createElement("div");
  box.className = "dialog inpw-about-dialog";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", "About SuperGeometry");

  box.innerHTML = `
    <header class="inpw-about-header">
      <img src="./inpw/startup.webp" alt="SuperGeometry">
      <h1>SuperGeometry</h1>
      <h2>Inpw Edition</h2>
      <div class="inpw-about-version">
        Version ${packageInfo.version} · Android Beta
      </div>
      <h3>Your creativity. Your tools. Your freedom.</h3>
      <p>Made by people, for people, with people.</p>
    </header>

    <section>
      <h3>A personal message</h3>

      <p>I am not the creator of SuperGeometry, and I do
      not claim credit for the incredible work behind
      its original development.</p>

      <p>SuperGeometry – Inpw Edition is simply an
      extension of that work, created with the kind
      permission of its original creator, to whom I
      am sincerely grateful.</p>

      <p>My motivation is not recognition or financial
      gain. I simply want to contribute to a community
      of people who create, share, learn and build
      together.</p>

      <p>I love beauty, thoughtful design, simplicity
      and the freedom to create. I believe that
      powerful software can also be beautiful,
      intuitive and accessible to everyone.</p>

      <p>This project is my modest contribution to
      that vision.</p>

      <p>I want this edition to evolve with its
      community. Everyone is welcome to share ideas,
      provide feedback, suggest improvements or
      contribute to its development.</p>

      <p>Different perspectives and experiences are
      what make open-source projects stronger.</p>

      <p>This is not an attempt to replace SuperGeometry,
      but to complement it, extend its possibilities
      and bring its incredible capabilities to
      more people.</p>

      <p>All credit for the original software and its
      foundations belongs to the SuperGeometry
      creator and its contributors.</p>

      <p>Thank you to everyone who creates, shares
      and contributes to making technology more
      accessible.</p>

      <p class="inpw-about-motto">
        Let's build something beautiful together.
      </p>

      <p class="inpw-about-signature">— Inpw</p>
    </section>

    <section>
      <h3>Our community</h3>
      <p>Free to use. Open to everyone.
      No subscriptions or locked premium features.</p>

      <div class="inpw-about-links">
        <a href="https://github.com/1npw/supergeometry.app">
          Source code <span>↗</span>
        </a>
        <a href="https://github.com/1npw/supergeometry.app/issues">
          Report a bug <span>↗</span>
        </a>
        <a href="https://github.com/1npw/supergeometry.app/discussions">
          Share ideas and suggestions <span>↗</span>
        </a>
        <a href="https://github.com/1npw/supergeometry.app/pulls">
          Contribute to development <span>↗</span>
        </a>
        <a href="https://github.com/1npw/supergeometry.app/releases">
          Releases and updates <span>↗</span>
        </a>
      </div>
    </section>

    <section>
      <h3>Original SuperGeometry</h3>
      <p>Built upon the incredible work of
      SuperGeometry. Extended with gratitude by Inpw.</p>

      <div class="inpw-about-links">
        <a href="https://supergeometry.app">
          Original website <span>↗</span>
        </a>
        <a href="https://github.com/superGeometry/supergeometry.app">
          Original source code <span>↗</span>
        </a>
        <a href="https://ko-fi.com/supergeometry">
          Support the original creator <span>↗</span>
        </a>
        <a href="https://makerworld.com/en/@supergeometry/upload">
          MakerWorld <span>↗</span>
        </a>
      </div>
    </section>

    <section>
      <h3>Licenses and acknowledgments</h3>

      <p>SuperGeometry and Inpw Edition are distributed
      under the GNU Affero General Public License,
      version 3 or later.</p>

      <p>Third-party components retain their respective
      licenses, including OpenCascade, replicad,
      Three.js, web-ifc and Capacitor.</p>

      <p>This is an unofficial Android edition.
      Permission to develop this edition does not
      imply official endorsement.</p>

      <div class="inpw-about-links">
        <a href="https://www.gnu.org/licenses/agpl-3.0.html">
          GNU AGPL license <span>↗</span>
        </a>
        <a href="https://github.com/1npw/supergeometry.app">
          Source and copyright notices <span>↗</span>
        </a>
      </div>
    </section>

    <footer>
      <button type="button" id="inpw-about-replay">
        ▶ Replay Super Splash
      </button>
      <div class="inpw-about-footer">
        FREE · OPEN SOURCE · COMMUNITY DRIVEN
      </div>
    </footer>
  `;

  const close = () => {
    document.removeEventListener("keydown", onKey);
    back.remove();
  };

  const onKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "inpw-about-close";
  closeButton.textContent = "×";
  closeButton.setAttribute("aria-label", "Close About");
  closeButton.onclick = close;

  box.prepend(closeButton);

  box.querySelectorAll<HTMLAnchorElement>("a").forEach(a => {
    a.target = "_blank";
    a.rel = "noopener noreferrer";
  });

  box.querySelector("#inpw-about-replay")
    ?.addEventListener("click", () => {
      close();
      initSplash(true);
    });

  back.addEventListener("pointerdown", event => {
    if (event.target === back) close();
  });

  document.addEventListener("keydown", onKey);

  back.append(box);
  document.body.append(back);
  closeButton.focus();
}

export function initInpwAbout(): void {
  if (Capacitor.getPlatform() !== "android") return;

  document.addEventListener("click", event => {
    const target = event.target;

    if (!(target instanceof Element)) return;
    if (!target.closest("#m-about")) return;

    event.preventDefault();
    event.stopImmediatePropagation();

    const menu = document.getElementById("more-menu");
    if (menu) menu.hidden = true;

    openInpwAbout();
  }, true);
}
