// Fails unless the named table exists in the public schema of DATABASE_URL.
// Used by the Postgres workflow to prove a migration actually created its table.
import pg from "pg";

const name = process.argv[2];
if (!name) {
  console.error("usage: node tests/postgres/assert-table.mjs <table>");
  process.exit(2);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const { rows } = await client.query("select to_regclass($1) as rel", [`public.${name}`]);
  if (!rows[0].rel) {
    console.error(`assert-table: ${name} does not exist`);
    process.exit(1);
  }
  console.log(`assert-table: ${name} exists`);
} finally {
  await client.end();
}
