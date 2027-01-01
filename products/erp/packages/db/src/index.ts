// ERP db package. Inherits books packages/db structure/conventions.
// Named deviation (plan section 6): auth tables are NOT redeclared
// here — they live once in @avuny/auth/drizzle and are re-exported;
// ERP generates its own migrations from them after Khaled approves
// the schema draft. The migration lands with drizzle/0000_*.sql and is
// applied by this package's drizzle-kit runner (db:migrate).
export * from "@avuny/auth/drizzle";
export * from "@avuny/jobs/drizzle";
