// Run after the build (npm run build does): writes dist/whats-new.json, every entry of What's new - a page any
// number of versions behind lists all that has come since its own (it was the newest eight days: further behind
// than that, the older ones were left out).
// A page that is a version behind asks the site for it in More > Update, and shows what the update brings before
// it is taken - the page itself only knows the list it was built with.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { UPDATES } from "../src/ui/updates";

const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
if (existsSync("dist")) {
  writeFileSync("dist/whats-new.json", JSON.stringify({ version: pkg.version, updates: UPDATES }));
  console.log(`dist/whats-new.json: version ${pkg.version}, ${UPDATES.length} entries`);
}
