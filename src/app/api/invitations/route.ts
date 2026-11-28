import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { db } from "@/db";
import { invitations, memberships } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  api,
  hashToken,
  HttpError,
  jsonBody,
  limited,
  requireHousehold,
} from "@/lib/server";

export const POST = api(async (request) => {
  const current = await requireHousehold();
  if (current.role !== "owner")
    throw new HttpError(
      403,
      "Only the household owner can create an invitation.",
    );
  await limited(`invite:${current.household.id}`, 5);
  const { email } = z
    .object({ email: z.email().trim().toLowerCase() })
    .parse(await jsonBody(request));
  if (email === current.user.email)
    throw new HttpError(400, "Use your partner's email address.");
  if (
    (
      await db
        .select()
        .from(memberships)
        .where(eq(memberships.householdId, current.household.id))
    ).length >= 2
  )
    throw new HttpError(409, "Your household already has two members.");
  const token = randomBytes(32).toString("hex");
  await db.insert(invitations).values({
    id: randomUUID(),
    householdId: current.household.id,
    email,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + 48 * 60 * 60_000),
  });
  return { url: `${process.env.BETTER_AUTH_URL}/join#${token}` };
});
