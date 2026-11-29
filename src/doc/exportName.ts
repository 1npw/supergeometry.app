// What an exported file is called.

/**
 * The name of an exported file (without its ending), from the bodies in it (`ids`; none given: all of them).
 *
 * One body: its own name - by itself in a project that has no name yet, after the project's name otherwise (left out
 * where it is the project's only body and was never given a name). Several: the project's name.
 */
export function exportName(project: string, bodies: { id: string; name: string }[], given: Record<string, string>, ids: string[] = []): string {
  const out = ids.length ? bodies.filter((b) => ids.includes(b.id)) : bodies;
  const p = project.trim();
  const untitled = !p || /^untitled$/i.test(p);
  if (out.length !== 1) return p || "Untitled";
  const own = given[out[0].id];
  const body = (own ?? out[0].name).replace(/[\/:*?"<>|]+/g, "-").trim() || "Body";
  if (untitled) return body;
  return bodies.length === 1 && !own ? p : `${p} - ${body}`;
}
