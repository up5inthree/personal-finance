import { existsSync, readFileSync } from "node:fs";
import pg from "pg";
import { hashPassword } from "better-auth/crypto";
if (existsSync(".env")) process.loadEnvFile(".env");
const email = process.argv[2]?.trim().toLowerCase();
if (!email || process.stdin.isTTY)
  throw new Error(
    "Provide the email as an argument and the new password on standard input. See README.md.",
  );
const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
if (password.length < 12 || password.length > 128)
  throw new Error("The password must contain 12–128 characters.");
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const client = await pool.connect();
try {
  const hash = await hashPassword(password);
  await client.query("BEGIN");
  const result = await client.query(
    "UPDATE auth_account SET password = $1, updated_at = now() WHERE provider_id = 'credential' AND user_id IN (SELECT u.id FROM auth_user u JOIN memberships m ON m.user_id = u.id WHERE lower(u.email) = $2) RETURNING user_id",
    [hash, email],
  );
  if (!result.rowCount)
    throw new Error("No household member with a password account was found.");
  await client.query("DELETE FROM auth_session WHERE user_id = $1", [
    result.rows[0].user_id,
  ]);
  await client.query("COMMIT");
  console.log("Password updated and existing sessions revoked.");
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  client.release();
  await pool.end();
}
