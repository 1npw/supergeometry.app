// More → Feedback: a bug report, posted on the app's GitHub issues, or a
// suggestion or a discussion, on its subreddit. The app has no server and no
// account, so it can't post by itself: it opens the site's own "new post" page
// in a new tab with the title and the text filled in, and the person posts it
// there (signed in). Nothing from the project goes along - only what's typed
// here and, if switched on, a short line with the app version and the browser -
// unless Attach this project is on (GitHub): then the project is downloaded as
// a zip for them to drag into GitHub's page (a site can't put a file into
// another site's form, and GitHub takes no attachments any other way).

import { icons } from "./icons";
import { el, textButton } from "./ui";
import { textField as typingBox } from "./textField";
import { openSupport } from "./support";
import { isInstalled } from "./install";
import { pageFacts } from "./steady";
import { plainDownload } from "../io/save";
import { zip } from "../io/threemf";

export const SUBREDDIT = "supergeometry";
const ISSUES = "https://github.com/superGeometry/supergeometry.app/issues/new";

type Kind = "bug" | "idea" | "talk";
const KINDS: { id: Kind; label: string; tag: string; title: string; text: string; label_: string }[] = [
  { id: "bug", label: "Bug report", tag: "Bug", title: "What went wrong, in a few words", text: "What you did, what you expected, and what happened instead.", label_: "bug" },
  { id: "idea", label: "Suggestion", tag: "Suggestion", title: "What you'd like, in a few words", text: "What it would do and where it would help.", label_: "enhancement" },
  { id: "talk", label: "Discussion", tag: "Discussion", title: "The topic", text: "Anything you'd like to talk about.", label_: "" },
];

/** A browser address has a length limit: the text stops well short of it. */
const MAX_TEXT = 4000;

/**
 * "Chrome 131, Android, phone": short, nothing that tells who it is. From an app on a home screen also how tall
 * the page is laid out against the screen ("installed, page 793 of 852, insets 59/34"): an iPhone's has come out
 * shorter than its screen, and only these numbers say which way.
 */
export function deviceLine(): string {
  const ua = navigator.userAgent;
  const browser =
    ua.match(/(Edg|OPR|SamsungBrowser|Firefox|FxiOS|CriOS|Chrome)\/(\d+)/)?.slice(1).join(" ").replace(/^Edg\b/, "Edge").replace(/^OPR\b/, "Opera").replace(/^CriOS\b/, "Chrome").replace(/^FxiOS\b/, "Firefox").replace(/^SamsungBrowser\b/, "Samsung Internet") ??
    (/Safari\//.test(ua) ? `Safari ${ua.match(/Version\/(\d+)/)?.[1] ?? ""}`.trim() : "Browser");
  const os = /Android/.test(ua) ? "Android" : /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "iOS" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "";
  const touch = matchMedia("(pointer: coarse)").matches;
  const kind = touch ? (Math.min(screen.width, screen.height) < 600 ? "phone" : "tablet") : "";
  const installed = kind && isInstalled() ? `installed, ${pageFacts()}` : "";
  return [browser, os, kind, installed].filter(Boolean).join(", ");
}

export function infoLine(): string {
  return `superGeometry.app ${__APP_VERSION__} · ${deviceLine()}`;
}

/** Reddit's "new text post" page for the subreddit, filled in. */
export function submitUrl(title: string, text: string): string {
  // %20 for spaces, not "+": every reader of the address takes it as a space.
  const q = Object.entries({ title, text, selftext: "true", type: "TEXT" }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  return `https://www.reddit.com/r/${SUBREDDIT}/submit?${q.join("&")}`;
}

/** GitHub's "new issue" page of the app's repository, filled in. (Its label is set only for those who may set one.) */
export function issueUrl(title: string, body: string, label: string): string {
  const q = Object.entries({ title, body, ...(label ? { labels: label } : {}) }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
  return `${ISSUES}?${q.join("&")}`;
}

/** The project to attach: its name and the project file as text (null: nothing made yet). */
export type FeedbackProject = () => { name: string; text: string } | null;

export function showFeedback(opts: { project?: FeedbackProject; say?: (text: string) => void } = {}): void {
  const back = el("div", "dialog-back");
  const box = el("form", "dialog feedback");
  const head = el("div", "library-head");
  head.append(el("div", "panel-title", "Feedback"));
  const closeBtn = el("button", "icon-btn library-close");
  closeBtn.type = "button";
  closeBtn.title = "Close";
  closeBtn.innerHTML = icons.close;
  head.append(closeBtn);

  const list = el("div", "dialog-list");
  // (What it is decides where it goes: a bug to GitHub's issues, a suggestion or a discussion to Reddit - the button
  // says which. A row of its own to choose was one thing more to read.)
  let kind: Kind = "bug";
  const kinds = el("div", "chip-list feedback-kinds");
  kinds.setAttribute("role", "radiogroup");
  const chips = KINDS.map((k) => {
    const c = el("button", "chip", k.label);
    c.type = "button";
    c.setAttribute("role", "radio");
    c.addEventListener("click", () => pick(k.id));
    kinds.append(c);
    return c;
  });

  const titleField = el("label", "dialog-field");
  titleField.append(el("span", "field-label", "Title"));
  const title = typingBox();
  title.maxLength = 280;
  titleField.append(title);

  const textField = el("label", "dialog-field");
  textField.append(el("span", "field-label", "Description"));
  const text = typingBox("", { multiline: true });
  text.maxLength = MAX_TEXT;
  textField.append(text);

  // Two switches, as Settings has them.
  const toggle = (label: string, hint: string) => {
    const row = el("button", "pop-row toggle-row feedback-toggle");
    row.type = "button";
    row.title = hint;
    row.append(el("span", "", label), el("span", "switch"));
    row.addEventListener("click", () => (row.classList.toggle("on"), paint()));
    return row;
  };
  const isOn = (row: HTMLElement) => row.classList.contains("on");
  // The project, zipped, to drag into GitHub's page: the problem seen, and fixed, on the very model.
  const project = opts.project?.() ?? null;
  const fileName = `${(project?.name || "Untitled").replace(/[\\/:*?"<>|]+/g, "-").trim() || "Untitled"}.super`;
  const attach = toggle("Attach this project", `${fileName}.zip - the problem can be seen and fixed on your own model`);
  // (Said once, plainly: what to do with it, and that it is public like the post.)
  const attachNote = el("div", "dialog-note feedback-note", "Downloads as a zip to drag into your post. The file will be public, so please remove any personal info from it first.");
  const info = toggle("Add app version and browser", infoLine());
  let zipped: Promise<Blob> | null = null;
  const makeZip = () => (zipped ??= zip([{ name: fileName, data: new TextEncoder().encode(project!.text) }]));

  list.append(kinds, titleField, textField, attach, attachNote, info);

  const row = el("div", "panel-buttons");
  const close = () => {
    back.remove();
    window.removeEventListener("keydown", onKey, true);
  };
  row.append(textButton("Cancel", "Esc", close));
  const post = textButton("Post on GitHub", "", () => void send(), true);
  const postName = post.firstChild;
  post.insertAdjacentHTML("beforeend", '<span class="feedback-out" aria-hidden="true">↗</span>');
  row.append(post);
  for (const b of row.querySelectorAll("button")) b.type = "button";

  // (Only a bug report goes to GitHub - and only it can take the project along.)
  const github = () => kind === "bug";
  const paint = () => {
    post.disabled = !title.value.trim();
    if (postName) postName.textContent = github() ? "Post on GitHub " : "Post on Reddit ";
    attach.hidden = !github() || !project;
    attachNote.hidden = attach.hidden || !isOn(attach);
    if (!attach.hidden && isOn(attach)) void makeZip();
  };
  title.addEventListener("input", paint);

  const pick = (id: Kind) => {
    kind = id;
    const k = KINDS.find((x) => x.id === id)!;
    chips.forEach((c, i) => {
      const on = KINDS[i].id === id;
      c.classList.toggle("on", on);
      c.setAttribute("aria-checked", String(on));
    });
    title.placeholder = k.title;
    text.placeholder = k.text;
    // Version and browser, and the project, help most with a bug: on for it, off for the others (either can be switched).
    info.classList.toggle("on", id === "bug");
    attach.classList.toggle("on", id === "bug");
    paint();
  };

  const send = async () => {
    const t = title.value.trim();
    if (!t) return void title.focus();
    const k = KINDS.find((x) => x.id === kind)!;
    let body = text.value.trim().slice(0, MAX_TEXT);
    if (isOn(info)) body += `${body ? "\n\n" : ""}---\n${infoLine()}`;
    if (!github()) {
      openSupport(submitUrl(`[${k.tag}] ${t}`, body));
      return close();
    }
    const withFile = !attach.hidden && isOn(attach);
    // (A note to them in GitHub's box, not shown in the issue once posted: where the file is to go.)
    if (withFile) body += `\n\n<!-- Drag ${fileName}.zip (just downloaded) into this box to attach your project, then remove this line -->`;
    // The page first, while the tap still counts (a page opened after waiting is blocked as a pop-up), then the zip -
    // made when the switch was on, so it is ready.
    openSupport(issueUrl(`[${k.tag}] ${t}`, body, k.label_));
    close();
    if (withFile) {
      plainDownload(await makeZip(), `${fileName}.zip`);
      opts.say?.(`${fileName}.zip downloaded: drag it into the description on GitHub, then press Create`);
    }
  };

  box.append(head, list, row);
  box.addEventListener("submit", (e) => (e.preventDefault(), void send()));
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") (e.preventDefault(), close());
    // Enter in the title sends; in the description it's a new line.
    else if (e.key === "Enter" && e.target === title) (e.preventDefault(), void send());
    e.stopPropagation();
  };
  closeBtn.addEventListener("click", close);
  back.addEventListener("pointerdown", (ev) => ev.target === back && close());
  window.addEventListener("keydown", onKey, true);
  back.append(box);
  document.body.append(back);
  pick("bug");
  // Not on a touch screen: its keyboard would cover the window before it's read.
  if (matchMedia("(pointer: fine)").matches) title.focus();
}
