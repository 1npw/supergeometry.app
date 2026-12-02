// A project opened again shows at once as it was last built on this device: what the engine gave the view (its
// bodies' meshes, sketches' planes, errors...) is kept with the steps it was built for, and given to the view straight
// away when the project opens with the same steps - while the engine builds it again behind (needed to edit it). A
// phone took seconds to show a part it had shown a minute before. (Its own store, apart from the projects': a
// project's text is never held up by its model's meshes. Each kept for the geometry engine that built it - not for
// the app's version: an update that leaves the engine as it was keeps them all - the projects opened last only, and
// forgotten with the project.)

import type { RegenResult } from "../kernel/protocol";
import type { Feature, ProjectDoc } from "./types";

const DB = "supergeometry-built";
const STORE = "built";
/** The most projects with a build kept (the ones opened last). */
const MOST = 12;
/** Bigger than this (the meshes' bytes) is not kept: writing it would hold the page up longer than building helps. */
const MOST_BYTES = 48 * 1024 * 1024;

interface Kept {
  key: string;
  at: number;
  result: RegenResult;
}

let opened: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  opened ??= new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opened;
}

function ask<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return db().then(
    (d) =>
      new Promise<T | null>((resolve) => {
        if (!d) return resolve(null);
        try {
          const req = work(d.transaction(STORE, mode).objectStore(STORE));
          req.onsuccess = () => resolve(req.result ?? null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
}

/** What a build is kept for: the steps and variables as built, by this geometry engine. */
export function builtKey(doc: Pick<ProjectDoc, "features" | "variables">, features: readonly Feature[] = doc.features): string {
  const text = JSON.stringify([features, doc.variables ?? null]);
  // (FNV-1a, two ways round: a key, not the megabytes of an import's steps.)
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return `${typeof __ENGINE_ID__ === "string" ? __ENGINE_ID__ : "dev"}:${text.length}:${a.toString(36)}:${b.toString(36)}`;
}

/** The build kept for the project, if it was for these steps. */
export async function builtFor(project: string, key: string): Promise<RegenResult | null> {
  const k = await ask<Kept>("readonly", (s) => s.get(project) as IDBRequest<Kept>);
  return k && k.key === key && k.result?.bodies ? k.result : null;
}

/** When each project's build was kept (on this device): to let go of the oldest. */
const INDEX = "supergeometry.built.v1";
function readIndex(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(INDEX) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}
function writeIndex(ix: Record<string, number>): void {
  try {
    localStorage.setItem(INDEX, JSON.stringify(ix));
  } catch {
    // (No room, or storage off: the builds stay as they are.)
  }
}

/** Keep the project's build (for the steps it was built from), and let go of the oldest beyond the most kept. */
export async function keepBuilt(project: string, key: string, result: RegenResult): Promise<void> {
  let bytes = 0;
  for (const b of result.bodies) bytes += b.positions.byteLength + b.normals.byteLength + b.indices.byteLength + b.edgePositions.byteLength;
  if (bytes > MOST_BYTES) return void (await forgetBuilt(project));
  // (No room for it: the project's saves come first - the builds kept are let go, this one not kept.)
  const put = await ask("readwrite", (s) => s.put({ key, at: Date.now(), result } satisfies Kept, project));
  if (put === null) {
    for (const k of Object.keys(readIndex())) await ask("readwrite", (s) => s.delete(k));
    return writeIndex({});
  }
  const ix = readIndex();
  ix[project] = Date.now();
  const old = Object.entries(ix).sort((x, y) => y[1] - x[1]).slice(MOST);
  for (const [k] of old) {
    delete ix[k];
    await ask("readwrite", (s) => s.delete(k));
  }
  writeIndex(ix);
}

/** The project's kept build, gone (the project deleted). */
export async function forgetBuilt(project: string): Promise<void> {
  await ask("readwrite", (s) => s.delete(project));
  const ix = readIndex();
  if (project in ix) delete ix[project], writeIndex(ix);
}
