import { randomUUID, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db, pool } from "@/db";
import { households, memberships, user } from "@/db/schema";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { api, hashToken, HttpError, jsonBody, limited } from "@/lib/server";
import { personInput } from "@/lib/validation";

export const POST = api(async (request) => {
  await limited("bootstrap", 12);
  const input = personInput
    .extend({
      token: z.string().max(200),
      householdName: z.string().trim().min(1).max(80),
      timezone: z.string().refine((v) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: v });
          return true;
        } catch {
          return false;
        }
      }, "Choose a valid timezone."),
    })
    .parse(await jsonBody(request));
  const expected = process.env.BOOTSTRAP_TOKEN;
  if (
    !expected ||
    expected.length < 32 ||
    !timingSafeEqual(
      Buffer.from(hashToken(input.token)),
      Buffer.from(hashToken(expected)),
    )
  )
    throw new HttpError(403, "The setup token is incorrect.");
  const lock = await pool.connect();
  let createdId: string | undefined;
  try {
    await lock.query("SELECT pg_advisory_lock(824051)");
    if (
      (await db.select({ id: households.id }).from(households).limit(1)).length
    )
      throw new HttpError(
        409,
        "This household is already set up. Sign in or use an invitation.",
      );
    const result = await auth.api.signUpEmail({
      body: { name: input.name, email: input.email, password: input.password },
    });
    createdId = result.user.id;
    await db.transaction(async (tx) => {
      const id = randomUUID();
      await tx
        .insert(households)
        .values({ id, name: input.householdName, timezone: input.timezone });
      await tx
        .insert(memberships)
        .values({ userId: result.user.id, householdId: id, role: "owner" });
    });
    createdId = undefined;
    return { ok: true };
  } catch (error) {
    if (createdId) await db.delete(user).where(eq(user.id, createdId));
    throw error;
  } finally {
    await lock.query("SELECT pg_advisory_unlock(824051)");
    lock.release();
  }
});
