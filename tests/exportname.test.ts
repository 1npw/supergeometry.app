// Run: npx tsx tests/exportname.test.ts
// An exported file is named after the body in it, where there is one.
import { exportName } from "../src/doc/exportName";
import { check, done } from "./kit";

const B = [{ id: "a", name: "Body 1" }, { id: "b", name: "Body 2" }];
check("no project name, one body picked of two, named Lid: Lid", exportName("Untitled", B, { a: "Lid" }, ["a"]) === "Lid");
check("...not named: Body 2", exportName("Untitled", B, {}, ["b"]) === "Body 2");
check("no project name, the only body: its name", exportName("Untitled", [B[0]], { a: "Bracket" }) === "Bracket");
check("no project name, both bodies in one file: Untitled", exportName("Untitled", B, { a: "Lid" }) === "Untitled");
check("a project called Box, one body picked of two: Box - Lid", exportName("Box", B, { a: "Lid" }, ["a"]) === "Box - Lid");
check("...its only body, never named: Box", exportName("Box", [B[0]], {}) === "Box");
check("...its only body, named: Box - Lid", exportName("Box", [B[0]], { a: "Lid" }) === "Box - Lid");
check("...both bodies: Box", exportName("Box", B, { a: "Lid" }) === "Box");
check("a name with signs a file cannot have: they are dashes", exportName("", [B[0]], { a: "Lid 1/2: top?" }) === "Lid 1-2- top-", exportName("", [B[0]], { a: "Lid 1/2: top?" }));
check("no bodies at all: the project's name", exportName("Box", [], {}) === "Box" && exportName("", [], {}) === "Untitled");
done();
