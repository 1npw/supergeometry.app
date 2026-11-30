// Run: npx tsx tests/refusestep.test.ts - a step the page says broke an engine down before is refused, with words, and
// the steps around it are built: the body before it shown, a later body too. Not refused once left out of the list.
import { check, done } from "./kit";
import { debugBodies, regenerate } from "../src/kernel/engine";
import { boxCage } from "../src/freeform/cage";
import type { Feature } from "../src/doc/types";

const ff = (id: string, x: number) => ({ id, name: id, type: "freeform", cage: boxCage([10, 10, 10], 1, [x, 0, 5]) }) as unknown as Feature;
const a = ff("ffA", 0);
const b = ff("ffB", 20);
const c = ff("ffC", 40);

const r1 = await regenerate([a, b, c], false, ["ffB"]);
const err = r1.errors.find((e) => e.featureId === "ffB");
check("the refused step says it broke the engine down", !!err && /run out of memory or break down/.test(err.message), r1.errors);
check("it made nothing", !debugBodies().has("ffB"));
check("the body before it is there", debugBodies().has("ffA"));
check("a body after it is there", debugBodies().has("ffC"));
check("nothing else refused", r1.errors.length === 1, r1.errors.map((e) => e.featureId));

const r2 = await regenerate([a, b, c], false, []);
check("left out of the list: built again", !r2.errors.length && debugBodies().has("ffB"), r2.errors);
done();
