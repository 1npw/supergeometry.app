import packageInfo from "../../package.json";

const RELEASES =
  "https://github.com/1npw/supergeometry.app/releases";

const API =
  "https://api.github.com/repos/1npw/supergeometry.app/releases?per_page=30";

const CHECK_INTERVAL = 60 * 60 * 1000;

export const isAndroidUpdate = () =>
  document.documentElement.dataset.nativeAndroid === "true";

export interface AndroidRelease {
  version: string;
  notes: string;
  url: string;
}

export type UpdateResult =
  | { status: "available"; release: AndroidRelease }
  | { status: "latest" }
  | { status: "unpublished" }
  | { status: "unavailable" };

function parseVersion(value: string): number[] | null {
  const m = value.match(
    /^v?(\d+)\.(\d+)\.(\d+)-inpw-beta[.-]?(\d+)$/i
  );
  return m ? m.slice(1).map(Number) : null;
}

function compare(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

export const androidVersion =
  `${packageInfo.version}-inpw-beta.1`;

let lastCheck = 0;
let cached: UpdateResult = { status: "unavailable" };
let pending: Promise<UpdateResult> | null = null;

async function fetchRelease(): Promise<UpdateResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(API, {
      cache: "no-store",
      signal: controller.signal,
      headers: { Accept: "application/vnd.github+json" },
    });

    if (!response.ok) return { status: "unavailable" };

    const releases = await response.json();
    if (!Array.isArray(releases)) {
      return { status: "unavailable" };
    }

    const current = parseVersion(androidVersion);
    if (!current) return { status: "unavailable" };

    const compatible = releases
      .filter(r =>
        !r.draft &&
        typeof r.tag_name === "string" &&
        parseVersion(r.tag_name) &&
        Array.isArray(r.assets) &&
        r.assets.some((a: any) =>
          typeof a.name === "string" &&
          a.name.toLowerCase().endsWith(".apk")
        )
      )
      .sort((a, b) =>
        compare(
          parseVersion(b.tag_name)!,
          parseVersion(a.tag_name)!
        )
      );

    const latest = compatible[0];

    if (!latest) return { status: "unpublished" };

    if (compare(parseVersion(latest.tag_name)!, current) <= 0) {
      return { status: "latest" };
    }

    return {
      status: "available",
      release: {
        version: latest.tag_name.replace(/^v/i, ""),
        notes: typeof latest.body === "string"
          ? latest.body : "",
        url: `${RELEASES}/tag/${encodeURIComponent(latest.tag_name)}`,
      },
    };
  } catch {
    return { status: "unavailable" };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkAndroidUpdate(
  force = false
): Promise<UpdateResult> {
  if (pending) return pending;

  if (!force && Date.now() - lastCheck < CHECK_INTERVAL) {
    return cached;
  }

  lastCheck = Date.now();

  pending = fetchRelease().then(result => {
    cached = result;
    return result;
  }).finally(() => {
    pending = null;
  });

  return pending;
}
