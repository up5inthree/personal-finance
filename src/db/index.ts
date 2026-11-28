import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

const globalDb = globalThis as unknown as { financePool?: pg.Pool };
export const pool =
  globalDb.financePool ??
  new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 8 });
if (process.env.NODE_ENV !== "production") globalDb.financePool = pool;
export const db = drizzle(pool, { schema });
