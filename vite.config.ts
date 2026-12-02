import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { defineConfig, type Plugin } from "vite";

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };

/**
 * Offline mode's download list: every file the app needs, and the build it
 * belongs to (the main script's name), written into dist/offline-files.json.
 */
function offlineFiles(): Plugin {
  let outDir = "dist";
  return {
    name: "offline-files",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const skip = new Set(["_headers", "robots.txt", "sitemap.xml", "og-image.png", "sw.js", "offline-files.json", "version.json"]);
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const n of readdirSync(dir)) {
          const p = join(dir, n);
          if (statSync(p).isDirectory()) walk(p);
          else {
            const rel = relative(outDir, p).replace(/\\/g, "/");
            if (!skip.has(rel)) files.push(rel);
          }
        }
      };
      walk(outDir);
      const html = readFileSync(join(outDir, "index.html"), "utf8");
      const build = html.match(/index-[\w-]+\.js/)?.[0] ?? String(Date.now());
      // The page under its address too (that's what the browser asks for).
      writeFileSync(join(outDir, "offline-files.json"), JSON.stringify({ build, files: ["./", ...files.sort()] }));
    },
  };
}

/**
 * What is live: dist/version.json names the commit it was built from and the
 * main script, so `npm run live` (or a glance at /version.json) tells whether
 * a push has reached the site.
 */
function versionFile(): Plugin {
  let outDir = "dist";
  return {
    name: "version-file",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const git = (cmd: string) => {
        try {
          return execSync(`git ${cmd}`, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
        } catch {
          return "";
        }
      };
      // The build server's own name for the commit when it has no git folder.
      const commit = git("rev-parse HEAD") || process.env.WORKERS_CI_COMMIT_SHA || process.env.CF_PAGES_COMMIT_SHA || "";
      const html = readFileSync(join(outDir, "index.html"), "utf8");
      const info = {
        version: pkg.version,
        commit,
        subject: commit ? git(`log -1 --format=%s ${commit}`) : "",
        script: html.match(/index-[\w-]+\.js/)?.[0] ?? "",
        built: new Date().toISOString(),
      };
      writeFileSync(join(outDir, "version.json"), JSON.stringify(info, null, 2));
    },
  };
}

/**
 * Which geometry engine this build has: a mark made of every file the engine's worker is built from (found by
 * following its imports from src/kernel/worker.ts) and of the versions of the geometry kernel it runs on. A model
 * kept as built (doc/built.ts) is kept for this mark: an update that changes only the screen - a button, a guide,
 * a colour - leaves the mark as it was, and every project still opens at once. (They were kept for the app's
 * version: each new version built every project again from nothing at its first opening.)
 */
function engineId(): string {
  const root = resolve(".");
  const seen = new Set<string>();
  const todo = [resolve("src/kernel/worker.ts")];
  const find = (from: string, spec: string): string | null => {
    const base = resolve(dirname(from), spec);
    for (const p of [base, `${base}.ts`, join(base, "index.ts")]) if (existsSync(p) && statSync(p).isFile()) return p;
    return null;
  };
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = readFileSync(file, "utf8");
    // (Its own files only - "./x", "../y": what it takes from a package goes by the package's version, below.)
    for (const m of text.matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) {
      const next = find(file, m[1]);
      if (next) todo.push(next);
    }
  }
  const h = createHash("sha1");
  for (const file of [...seen].sort()) {
    h.update(relative(root, file).replace(/\\/g, "/"));
    // (Line ends as one kind: the same files give the same mark on any machine.)
    h.update(readFileSync(file, "utf8").replace(/\r\n/g, "\n"));
  }
  const all = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  for (const dep of ["replicad", "replicad-opencascadejs", "three"]) h.update(`${dep}@${all.dependencies?.[dep] ?? all.devDependencies?.[dep] ?? ""}`);
  return h.digest("hex").slice(0, 12);
}

export default defineConfig({
  // Relative base so the build works from any static host sub-path (GitHub Pages etc.).
  base: "./",
  define: { __APP_VERSION__: JSON.stringify(pkg.version), __ENGINE_ID__: JSON.stringify(engineId()) },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["replicad-opencascadejs"] },
  build: { target: "es2022", chunkSizeWarningLimit: 4000 },
  plugins: [offlineFiles(), versionFile()],
});
