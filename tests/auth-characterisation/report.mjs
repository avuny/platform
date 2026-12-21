import { CASES } from "./harness/cases.mjs";

const target = process.env.AUTH_CHAR_TARGET ?? "(none)";
const byClass = (c) => CASES.filter((x) => x.classification === c).length;
console.log(`auth characterisation report`);
console.log(`target: ${target}${process.env.AUTH_CHAR_BASE_URL ? ` @ ${process.env.AUTH_CHAR_BASE_URL}` : ""}`);
console.log(`catalogue: ${CASES.length} cases (keep ${byClass("keep")}, fix ${byClass("fix")}, unclassified ${byClass("unclassified")})`);
for (const c of CASES.filter((x) => x.classification === "fix")) {
  console.log(`  fix ${c.id} (${c.divergence})`);
}
if (!process.env.AUTH_CHAR_TARGET) {
  console.log("HTTP cases: NOT RUN — no target configured. Unit/snapshot tests only. This is not a green S0.");
  console.log("To run the measured books rig: tests/auth-characterisation/rig/run.sh (see README.md)");
} else {
  console.log("HTTP cases: run node --test http.test.mjs with the rig env (README.md); S0 measured 28/28 pass on books 2026-12-22.");
}
