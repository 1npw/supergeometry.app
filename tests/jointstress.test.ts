// Run: npx tsx tests/jointstress.test.ts
// Assembly joints at their edges: an axis of no length, values that are not numbers or are huge, limits the wrong
// way round, joints that follow each other in a loop or by a ratio that is not a number, a chain of 200 hinges,
// a screw of pitch 0, explode with no sizes known. A body is never squashed, never lost (no NaN), never sent off
// to infinity.
import type { Vec3 } from "../src/doc/types";
import { apply, effective, solve, type Joint, type Mat4 } from "../src/assembly/joints";
import { check, done } from "./kit";

const J = (id: string, type: Joint["type"], a: string, b: string, origin: Vec3, axis: Vec3, more: Partial<Joint> = {}): Joint => ({ id, name: id, type, a, b, origin, axis, ...more });
const near = (p: Vec3, q: Vec3, tol = 1e-6) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < tol;
const finite = (m: Mat4 | undefined) => !!m && m.every(Number.isFinite);
/** A move that keeps sizes: its three columns of unit length and square to each other. */
const rigid = (m: Mat4) => {
  const c = [0, 4, 8].map((k) => [m[k], m[k + 1], m[k + 2]]);
  const d = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return c.every((v) => Math.abs(d(v, v) - 1) < 1e-9) && Math.abs(d(c[0], c[1])) < 1e-9 && Math.abs(d(c[1], c[2])) < 1e-9 && Math.abs(d(c[0], c[2])) < 1e-9;
};

{
  const j = J("h", "hinge", "base", "door", [0, 0, 0], [0, 0, 0]);
  const m = solve([j], ["base", "door"], { h: 90 }).get("door")!;
  check("a hinge whose axis has no length, at 90: the door not squashed (left where it is, or turned round some line)", finite(m) && rigid(m), m);
  const s = J("s", "slide", "base", "door", [0, 0, 0], [0, 0, 0]);
  const ms = solve([s], ["base", "door"], { s: 25 }).get("door")!;
  check("a slide along no direction: the door not lost", finite(ms) && rigid(ms), ms);
}
{
  const j = J("h", "hinge", "base", "door", [10, 0, 0], [0, 0, 1]);
  for (const [what, v] of [["not a number", NaN], ["infinite", Infinity], ["minus infinite", -Infinity]] as [string, number][]) {
    const m = solve([j], ["base", "door"], { h: v }).get("door")!;
    check(`a hinge's value ${what}: the door not lost (a finite, rigid move)`, finite(m) && rigid(m), m);
  }
  const big = solve([j], ["base", "door"], { h: 360 * 1e6 + 90 }).get("door")!;
  check("a hinge at a million turns and a quarter: a quarter turn, near enough", finite(big) && near(apply(big, [20, 0, 0]), [10, 10, 0], 1e-3), apply(big, [20, 0, 0]));
  const lim = J("h", "hinge", "base", "door", [10, 0, 0], [0, 0, 1], { min: 90, max: 0 });
  const e = effective([lim], { h: 45 });
  check("limits the wrong way round (from 90 to 0): a value inside them, finite", Number.isFinite(e.h) && e.h >= 0 && e.h <= 90, e);
  const nanLim = J("h", "hinge", "base", "door", [10, 0, 0], [0, 0, 1], { min: NaN, max: NaN });
  check("limits that are not numbers: the value as asked", effective([nanLim], { h: 30 }).h === 30, effective([nanLim], { h: 30 }));
}
{
  const a = J("a", "hinge", "base", "g1", [0, 0, 0], [0, 0, 1], { drive: { joint: "b", ratio: -2 } });
  const b = J("b", "hinge", "base", "g2", [30, 0, 0], [0, 0, 1], { drive: { joint: "a", ratio: -0.5 } });
  const e = effective([a, b], { a: 10, b: 20 });
  check("two joints following each other in a loop: finite values, no hang", Number.isFinite(e.a) && Number.isFinite(e.b), e);
  const r = J("r", "hinge", "base", "g2", [30, 0, 0], [0, 0, 1], { drive: { joint: "x", ratio: NaN } });
  const x = J("x", "hinge", "base", "g1", [0, 0, 0], [0, 0, 1]);
  const e2 = effective([x, r], { x: 30 });
  const m = solve([x, r], ["base", "g1", "g2"], { x: 30 }).get("g2")!;
  check("following by a ratio that is not a number: the gear not lost", finite(m) && rigid(m), [e2, m]);
  const gone = J("r", "hinge", "base", "g2", [30, 0, 0], [0, 0, 1], { drive: { joint: "nobody", ratio: 2 } });
  check("following a joint that is gone: its own value", effective([gone], { r: 15 }).r === 15, effective([gone], { r: 15 }));
}
{
  const s = J("s", "screw", "bolt", "nut", [0, 0, 0], [0, 0, 1], { pitch: 0 });
  const m = solve([s], ["bolt", "nut"], { s: 720 }).get("nut")!;
  check("a screw of pitch 0, two turns: turned, not moved along, not lost", finite(m) && rigid(m) && Math.abs(m[14]) < 1e-9, m);
  const n = J("s", "screw", "bolt", "nut", [0, 0, 0], [0, 0, 1], { pitch: -1.5 });
  const mn = solve([n], ["bolt", "nut"], { s: 360 }).get("nut")!;
  check("a screw of pitch below 0 (left-handed), one turn: 1.5 the other way", finite(mn) && Math.abs(mn[14] + 1.5) < 1e-9, mn[14]);
}
{
  // A chain of 200 hinges in a row, each 10 along, each turned 1.8 degrees: the end has gone half way round.
  const bodies = Array.from({ length: 201 }, (_, i) => `b${i}`);
  const joints = bodies.slice(1).map((b, i) => J(`j${i}`, "hinge", bodies[i], b, [10 * (i + 1), 0, 0], [0, 0, 1]));
  const values = Object.fromEntries(joints.map((j) => [j.id, 1.8]));
  const t0 = performance.now();
  const out = solve(joints, bodies, values);
  const ms = performance.now() - t0;
  const end = out.get("b200")!;
  check("a chain of 200 hinges: solved quickly, every move rigid", ms < 1000 && [...out.values()].every((m) => finite(m) && rigid(m)), `${ms.toFixed(1)} ms`);
  // Each link 10 long turned a further 1.8 degrees: the last body has turned 360 in all, so its own frame is home again.
  check("... the last link has turned 360 degrees in all (its frame as it was)", Math.abs(end[0] - 1) < 1e-6 && Math.abs(end[1]) < 1e-6, end.slice(0, 3));
}
{
  const j = J("f", "fixed", "a", "b", [0, 0, 0], [0, 0, 1]);
  const m = solve([j], ["a", "b"], {}, undefined, { factor: 1, centers: {}, sizes: {} });
  check("exploded with no middles or sizes known: nobody lost", [...m.values()].every(finite), [...m.entries()]);
  const k = J("h", "hinge", "a", "b", [0, 0, 0], [0, 0, 1]);
  const m2 = solve([k], ["a", "b"], {}, undefined, { factor: 1, centers: { a: [0, 0, 0], b: [0, 0, 0] }, sizes: { a: 5, b: 5 } });
  check("exploded, two bodies with the same middle: nobody lost", [...m2.values()].every(finite), [...m2.entries()]);
  const m3 = solve([k], ["a", "b"], {}, undefined, { factor: NaN, centers: { a: [0, 0, 0], b: [0, 0, 5] }, sizes: { a: 5, b: 5 } });
  check("exploded by a factor that is not a number: nobody lost", [...m3.values()].every(finite), [...m3.entries()]);
}
{
  const self = J("x", "hinge", "a", "a", [0, 0, 0], [0, 0, 1]);
  const m = solve([self], ["a"], { x: 90 });
  check("a joint from a body to itself: ignored", !m.has("a") || finite(m.get("a")) , [...m.entries()]);
  const ghost = J("x", "hinge", "a", "missing", [0, 0, 0], [0, 0, 1]);
  const g = solve([ghost], ["a"], { x: 90 });
  check("a joint to a body that is gone: ignored", !g.has("missing"), [...g.keys()]);
}
done();
