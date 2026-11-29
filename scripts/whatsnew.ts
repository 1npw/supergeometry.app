// Run after the build (npm run build does): writes dist/whats-new.json, the newest entries of What's new.
// A page that is a version behind asks the site for it in More > Update, and shows what the update brings before
// it is taken - the page itself only knows the list it was built with.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { UPDATES } from "../src/ui/updates";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
if (existsSync("dist")) {
  writeFileSync("dist/whats-new.json", JSON.stringify({ version: pkg.version, updates: UPDATES.slice(0, 8) }));
  console.log(`dist/whats-new.json: version ${pkg.version}, ${Math.min(8, UPDATES.length)} entries`);
}
