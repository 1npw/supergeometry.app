// Newer version available? The page checks the site now and then (and when
// you come back to it); if a new build is out, More pulses and its Update
// item carries a NEW badge - no notice over the work.
// Updating - or More → Update - clears the browser's stored copies of
// the app's files and reloads. Your project is saved first and stays.

import { el } from "./ui";
import { isAndroidUpdate, checkAndroidUpdate } from "../inpw/update";
import { UPDATES, type Update } from "./updates";

/** What the version that is out has and this page has not: its number, and the new lines of What's new. */
export interface Coming {
  version: string;
  /** Day by day, newest first: only the days that have something this page has not. */
  days: Update[];
}

/**
 * What an update would bring: asked of the site's /whats-new.json (the newest entries of What's new, written out
 * with every build) and set against the list this page was built with. Null where the site cannot say (no
 * connection, an older build on it); no days where this page is the newest.
 */
export async function comingUpdate(): Promise<Coming | null> {
  try {
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), 3500);
    const res = await fetch(`/whats-new.json?check=${Date.now()}`, { cache: "no-store", signal: stop.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const live = (await res.json()) as { version?: unknown; updates?: Update[] };
    if (typeof live.version !== "string" || !Array.isArray(live.updates)) return null;
    const have = new Set(UPDATES.flatMap((u) => [...(u.added ?? []), ...(u.fixed ?? [])]));
    const fresh = (lines: string[] | undefined) => (lines ?? []).filter((line) => typeof line === "string" && !have.has(line));
    const days = live.updates.map((u) => ({ date: String(u.date), added: fresh(u.added), fixed: fresh(u.fixed) })).filter((u) => u.added.length || u.fixed.length);
    return { version: live.version, days };
  } catch {
    return null;
  }
}

/** The app's main script of this page (its name changes with every build). */
export function loadedBuild(): string | null {
  const s = [...document.querySelectorAll<HTMLScriptElement>("script[src]")].map((x) => x.src).find((src) => /\/assets\/index-[\w-]+\.js/.test(src));
  return s ? (s.match(/index-[\w-]+\.js/)?.[0] ?? null) : null;
}

/**
 * The main script of the build that is out now. Asked of /version.json, a few hundred bytes that say it - the
 * whole page was fetched for this (half of all the site's requests, ten for each visit), to find one file's name
 * in it. Where there is no such file (an older build still being served), the page as before.
 */
async function liveBuild(mine: string): Promise<string | null> {
  try {
    const res = await fetch(`/version.json?check=${Date.now()}`, { cache: "no-store" });
    const script = res.ok ? ((await res.json()) as { script?: unknown }).script : null;
    // The same as this page: nothing new, and nothing more to ask. Another: the page itself has the last word (a
    // stale copy of the small file must not put a NEW badge on a page that is the newest).
    if (script === mine) return script;
  } catch {
    // (No such file, or not what it should be: the page.)
  }
  try {
    const res = await fetch(`/?check=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.text()).match(/index-[\w-]+\.js/)?.[0] ?? null;
  } catch {
    return null; // offline: nothing to say
  }
}

/** Not asked again sooner than this (coming back to the tab asks, and people flick between tabs). */
const CHECK_APART = 5 * 60_000;

/** Offline mode's part (src/ui/offline.ts): stores a new version as it comes out. */
interface OfflineStore {
  readonly on: boolean;
  download(fresh: boolean): Promise<boolean>;
}

export class Updates {
  offline: OfflineStore | null = null;

  /** `beforeReload` saves the project before the page is reloaded. */
  constructor(private beforeReload: () => Promise<void>) {
    // Only a built site has a build to compare (not the dev server).
    if (isAndroidUpdate()) {
      const due = () => {
        if (document.visibilityState === "visible")
          void this.check();
      };
      setTimeout(due, 20_000);
      setInterval(due, 60 * 60_000);
      document.addEventListener("visibilitychange", due);
      return;
    }
    if (!loadedBuild()) return;
    // A while after the start, then every ten minutes while the page is looked at, and on coming back to it if it
    // has been a while. (A tab left open out of sight asked six times an hour all day; every flick back to the
    // tab asked again.)
    const due = () => document.visibilityState === "visible" && Date.now() - this.asked >= CHECK_APART && void this.check();
    setTimeout(() => void this.check(), 20_000);
    setInterval(due, 10 * 60_000);
    document.addEventListener("visibilitychange", due);
    // (More opened: what its Update item says - NEW, or Latest version - is of now, not of ten minutes ago.)
    document.getElementById("more-btn")?.addEventListener("click", () => Date.now() - this.asked >= 60_000 && void this.check());
    // A part of the app that is loaded when first used (Feedback, a file format) is gone from the site: a newer
    // version is out, and this page's own files went with the old one. Said the way a new version is - More and
    // its Update item marked - and asked of the site at once.
    window.addEventListener("vite:preloadError", () => (this.markPending(), void this.check()));
  }

  /** When the site was last asked. */
  private asked = 0;

  /** More pulses; its Update item gets a NEW badge. */
  private markPending(): void {
    document.body.classList.add("update-pending");
    const item = document.getElementById("m-update");
    item?.querySelector(".update-latest")?.remove();
    if (item && !item.querySelector(".new-badge")) item.append(el("span", "new-badge", "NEW"));
  }

  /** The site was asked, and this page is the version that is out: the Update item says so, where NEW would be. */
  private markLatest(): void {
    const item = document.getElementById("m-update");
    if (item && !item.querySelector(".new-badge") && !item.querySelector(".update-latest")) item.append(el("span", "menu-soon update-latest", "Latest version"));
  }

  /** Is a newer build out? Marks More if so. Returns whether it is. */
  async check(): Promise<boolean> {
    if (isAndroidUpdate()) {
      const result = await checkAndroidUpdate();
      if (result.status === "available") {
        this.markPending();
        return true;
      }
      if (result.status === "latest") {
        document.body.classList.remove("update-pending");
        document.getElementById("m-update")
          ?.querySelector(".new-badge")?.remove();
        this.markLatest();
      }
      return false;
    }
    this.asked = Date.now();
    const mine = loadedBuild();
    const live = mine ? await liveBuild(mine) : null;
    if (mine && live === mine) this.markLatest();
    if (!mine || !live || live === mine) return false;
    // Said at once: More lit, NEW on Update. (It waited for Offline mode's download of the new version first - on
    // a slow line, or with the download asleep in the background, More stayed dark until it was opened and the
    // percent had run to its end.)
    this.markPending();
    // Offline mode: the new version is downloaded now, so it's there next start even with no connection.
    if (this.offline?.on) void this.offline.download(false);
    return true;
  }

  /**
   * Clear every stored copy of the app's files (Cache Storage, service
   * workers) and reload from the site. The project is saved first.
   */
  async reset(): Promise<void> {
    if (isAndroidUpdate()) return;
    await this.beforeReload();
    // Offline mode: the stored copy is downloaded again (the newest version), not removed.
    if (this.offline?.on && navigator.onLine) {
      await this.offline.download(true);
      location.reload();
      return;
    }
    try {
      if ("caches" in window) for (const k of await caches.keys()) await caches.delete(k);
    } catch {
      // nothing stored
    }
    try {
      for (const r of (await navigator.serviceWorker?.getRegistrations?.()) ?? []) await r.unregister();
    } catch {
      // none
    }
    // A fresh address so no stored copy of the page is used.
    const url = new URL(location.href);
    url.searchParams.set("v", String(Date.now()));
    location.replace(url.toString());
  }
}
