import { existsSync } from "node:fs";
import pg from "pg";
if (existsSync(".env")) process.loadEnvFile(".env");
const target = process.env.FINANCE_TEST_DATABASE_URL;
if (!target)
  throw new Error(
    "FINANCE_TEST_DATABASE_URL must point to a dedicated _e2e database.",
  );
const url = new URL(target);
const database = url.pathname.slice(1);
if (!/^[a-z_][a-z0-9_]*_e2e$/.test(database))
  throw new Error(
    "Refusing to reset a database whose name does not end in _e2e.",
  );
const admin = new URL(target);
admin.pathname = "/postgres";
const pool = new pg.Pool({ connectionString: admin.toString() });
try {
  const result = await pool.query(
    "SELECT 1 FROM pg_database WHERE datname = $1",
    [database],
  );
  if (!result.rowCount) await pool.query(`CREATE DATABASE "${database}"`);
} finally {
  await pool.end();
}
const testPool = new pg.Pool({ connectionString: target });
try {
  await testPool.query(
    "DROP SCHEMA public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public",
  );
} finally {
  await testPool.end();
}
process.env.DATABASE_URL = target;
await import("./migrate.mjs");
