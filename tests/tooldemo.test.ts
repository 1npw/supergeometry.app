// Run: npx tsx tests/tooldemo.test.ts - the video guide's scenes: every one runs through without failing, both
// drawn whole and asked only for its words (as the window times them). And the stylesheet: the guide's window put
// away is not shown, whatever layout it has (a phone's strip is a grid: that rule kept it on screen once).
import { readFileSync } from "node:fs";
import { tryDemos } from "../src/ui/toolDemo";

let failed = 0;
const check = (name: string, ok: boolean, more = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${more ? ` - ${more}` : ""}`);
};
const bad = tryDemos();
check("every scene runs, whole and for its words", !bad.length, bad.join("; "));
const css = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
check("the guide's window put away is not shown, in any layout", /\.tool-demo\[hidden\]\s*\{\s*display:\s*none\s*!important;/.test(css));
console.log(failed ? `${failed} FAILED` : "all 2 passed");
process.exit(failed ? 1 : 0);
