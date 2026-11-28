import { headers } from "next/headers";
import { eq, sql } from "drizzle-orm";
import { createHash } from "node:crypto";
import { z } from "zod";
import { auth } from "./auth";
import { db } from "@/db";
import { households, memberships, rateLimits } from "@/db/schema";

import { HttpError } from "./http-error";
export { HttpError };
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export async function getHousehold() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const [membership] = await db
    .select({ household: households, role: memberships.role })
    .from(memberships)
    .innerJoin(households, eq(memberships.householdId, households.id))
    .where(eq(memberships.userId, session.user.id));
  if (!membership) return null;
  return { ...membership, user: session.user };
}
export async function requireHousehold() {
  const current = await getHousehold();
  if (!current) throw new HttpError(401, "Please sign in to continue.");
  return current;
}
export function assertOrigin(request: Request) {
  if (
    !process.env.BETTER_AUTH_URL ||
    request.headers.get("origin") !==
      new URL(process.env.BETTER_AUTH_URL).origin
  )
    throw new HttpError(
      403,
      "This request could not be verified. Refresh and try again.",
    );
}
export async function limited(key: string, max: number) {
  const now = new Date();
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, resetAt: new Date(now.getTime() + 15 * 60_000) })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${rateLimits.resetAt} < ${now} THEN 1 ELSE ${rateLimits.count} + 1 END`,
        resetAt: sql`CASE WHEN ${rateLimits.resetAt} < ${now} THEN ${new Date(now.getTime() + 15 * 60_000)} ELSE ${rateLimits.resetAt} END`,
      },
    })
    .returning();
  if (row.count > max)
    throw new HttpError(
      429,
      "Too many attempts. Please try again in 15 minutes.",
    );
}
export async function jsonBody(request: Request, maxBytes = 16_384) {
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "Enter valid form details.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new HttpError(413, "This request is too large.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)),
    );
  } catch {
    throw new HttpError(400, "Enter valid form details.");
  }
}
export function api(handler: (request: Request) => Promise<unknown>) {
  return async (request: Request) => {
    try {
      if (!["GET", "HEAD"].includes(request.method)) assertOrigin(request);
      const result = await handler(request);
      if (result instanceof Response) return result;
      return Response.json(result, {
        headers: { "Cache-Control": "no-store" },
      });
    } catch (error) {
      if (error instanceof HttpError)
        return Response.json(
          { error: error.message },
          { status: error.status },
        );
      if (error instanceof z.ZodError)
        return Response.json(
          { error: error.issues[0]?.message ?? "Check the form details." },
          { status: 400 },
        );
      console.error(
        "Request failed:",
        error instanceof Error ? error.name : "UnknownError",
      );
      return Response.json(
        {
          error:
            "Unable to complete this request. Check your details and try again.",
        },
        { status: 500 },
      );
    }
  };
}
