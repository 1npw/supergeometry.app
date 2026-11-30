// Run: npx tsx tests/targetgone.test.ts - an Add or a Cut whose body is gone (a Subtract after the sketch was drawn
// on it used it up): it goes on the body it meets, with a note, not refused. (Rings drawn on a bracelet's end block,
// added to the bar after the block had been subtracted from it and made again: "A body it uses no longer exists".)
import type { Feature } from "../src/doc/types";
import { after, block, check, circle, done, extrude, near, sketch, volume, XY } from "./kit";

// The bar B, 100 x 20 x 10; a block A over its end, subtracted from it - A is gone.
const base: Feature[] = [
  ...block("B", 100, 20, 10),
  ...block("A", 10, 20, 10, [-5, 0, 0]),
  { id: "S1", name: "Subtract 01", type: "boolean", op: "subtract", target: "B", tools: ["A"], whole: [] } as unknown as Feature,
];
const b0 = await after(base, "B");
const v0 = volume(b0.body);
check("the bar with its end taken off by the block", !b0.errors.length && near(v0, 95 * 20 * 10, 1e-3) && !b0.r.bodies.some((b) => b.id === "A"), { errors: b0.errors, v0 });

const ring = sketch("s2", XY(10), [circle("c", 50, 10, 5)]);
const area = Math.PI * 25;
for (const [mode, d, want, what] of [["join", 6, v0 + area * 6, "added to the bar"], ["cut", -4, v0 - area * 4, "cut from the bar"], ["auto", 6, v0 + area * 6, "added (auto) to the bar"]] as const) {
  const got = await after([...base, ring, extrude("E", ring, d, mode, { target: "A", byDirection: true, separate: true })], "B");
  const notes = ((got.r as any).notes ?? []).map((n: any) => n.message).join(" ");
  check(`${mode}, its body gone: ${what}, with a note`, !got.errors.length && near(volume(got.body), want, 1e-3) && got.r.bodies.length === 1 && /went on the body it meets/.test(notes), { errors: got.errors, v: volume(got.body), want, notes, bodies: got.r.bodies.map((b) => b.id) });
}
// New body asked for: the body named does not matter - no note.
{
  const got = await after([...base, ring, extrude("E", ring, 6, "new", { target: "A" })]);
  const notes = ((got.r as any).notes ?? []).map((n: any) => n.message).join(" ");
  check("new body, its body gone: a body of its own, no note", !got.errors.length && got.r.bodies.length === 2 && !/went on the body/.test(notes), { errors: got.errors, notes });
}
done();
