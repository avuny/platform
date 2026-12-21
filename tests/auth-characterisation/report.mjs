import { CASES } from "./harness/cases.mjs";

const target = process.env.AUTH_CHAR_TARGET ?? "(none)";
const byClass = (c) => CASES.filter((x) => x.classification === c).length;
console.log(`auth characterisation report`);
console.log(`target: ${target}${process.env.AUTH_CHAR_BASE_URL ? ` @ ${process.env.AUTH_CHAR_BASE_URL}` : ""}`);
console.log(`catalogue: ${CASES.length} cases (keep ${byClass("keep")}, fix ${byClass("fix")}, unclassified ${byClass("unclassified")})`);
if (!process.env.AUTH_CHAR_TARGET) {
  console.log("HTTP cases: NOT RUN — no named books instance configured. Unit/snapshot tests only. This is not a green S0.");
  console.log("To run: start books with MESSAGE_SENDER_MODE=capture MESSAGE_OUTBOX_FILE=/tmp/outbox.jsonl, then AUTH_CHAR_TARGET=books AUTH_CHAR_BASE_URL=http://localhost:<port> AUTH_CHAR_OUTBOX_FILE=/tmp/outbox.jsonl npm test");
}
