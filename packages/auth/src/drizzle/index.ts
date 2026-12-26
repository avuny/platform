export * from "./schema.js";
// The production adapters (plan 5.2: ./drizzle is the only production
// implementation). Exported so a composition root can actually wire them:
// until this line existed the stores were reachable only by relative path
// inside this package, which is why every consumer used ./testing and why
// the erp/api entry had nothing to compose (#162).
export * from "./store.js";
