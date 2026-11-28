import { randomUUID } from "node:crypto";
import { db } from "@/db";
import { bankAccounts, households } from "@/db/schema";
import { api, jsonBody, requireHousehold, HttpError } from "@/lib/server";
import { accountInput } from "@/lib/validation";
import { parseOpeningBalance } from "@/lib/finance";
import { and, eq, sql } from "drizzle-orm";

export const POST = api(async (request) => {
  const { household } = await requireHousehold();
  const input = accountInput.parse(await jsonBody(request));
  const amount = parseOpeningBalance(input.openingBalance);
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM ${households} WHERE id = ${household.id} FOR UPDATE`,
    );
    if (
      (
        await tx
          .select({ id: bankAccounts.id })
          .from(bankAccounts)
          .where(
            and(
              eq(bankAccounts.householdId, household.id),
              eq(bankAccounts.source, "sample"),
            ),
          )
          .limit(1)
      ).length
    )
      throw new HttpError(
        409,
        "Clear sample accounts before adding real accounts.",
      );
    const [account] = await tx
      .insert(bankAccounts)
      .values({
        id: randomUUID(),
        householdId: household.id,
        name: input.name,
        institution: input.institution || "Manual account",
        type: input.type,
        ownership: input.ownership,
        openingBalanceCents: ["credit", "loan"].includes(input.type)
          ? -amount
          : amount,
      })
      .returning({ id: bankAccounts.id });
    return account;
  });
});
