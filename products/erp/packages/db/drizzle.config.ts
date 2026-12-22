import { defineConfig } from "drizzle-kit";

// Books shape (books packages/db/drizzle.config.ts), narrowed to what
// this package owns. DATABASE_URL is read only by migrate/push; generate
// derives the DDL from the schema barrel and needs no database.
export default defineConfig({
  schema: "./dist/schema.js",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
});
