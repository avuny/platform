// ERP db package. Inherits books packages/db structure/conventions.
// Named deviation (plan section 6): auth tables are NOT redeclared
// here — they live once in @avuny/auth/drizzle and are re-exported;
// ERP generates its own migrations from them after Khaled approves
// the schema draft. No migration exists yet (schema gate).
export * from "@avuny/auth/drizzle";
