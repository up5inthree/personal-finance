import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, pool } from "@/db";
import { households, invitations, memberships, user } from "@/db/schema";
import { auth } from "@/lib/auth";
import { api, hashToken, HttpError, jsonBody, limited } from "@/lib/server";
import { personInput } from "@/lib/validation";

export const POST = api(async (request) => {
  await limited("join", 20);
  const input = personInput
    .extend({ token: z.string().min(32).max(200) })
    .parse(await jsonBody(request));
  const lock = await pool.connect();
  let createdId: string | undefined;
  try {
    await lock.query("SELECT pg_advisory_lock(824051)");
    const [invite] = await db
      .select()
      .from(invitations)
      .where(eq(invitations.tokenHash, hashToken(input.token)));
    if (
      !invite ||
      invite.email !== input.email ||
      invite.consumedAt ||
      invite.expiresAt < new Date()
    )
      throw new HttpError(
        400,
        "This invitation is invalid, expired, or for a different email address.",
      );
    if (
      (
        await db
          .select()
          .from(memberships)
          .where(eq(memberships.householdId, invite.householdId))
      ).length >= 2
    )
      throw new HttpError(409, "This household already has two members.");
    const [household] = await db
      .select()
      .from(households)
      .where(eq(households.id, invite.householdId));
    if (!household)
      throw new HttpError(400, "This invitation is no longer available.");
    const result = await auth.api.signUpEmail({
      body: { name: input.name, email: input.email, password: input.password },
    });
    createdId = result.user.id;
    await db.transaction(async (tx) => {
      await tx.insert(memberships).values({
        userId: result.user.id,
        householdId: invite.householdId,
        role: "member",
      });
      await tx
        .update(invitations)
        .set({ consumedAt: new Date() })
        .where(eq(invitations.id, invite.id));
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
