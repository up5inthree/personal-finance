import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { bankAccounts, transactions } from "@/db/schema";
import { api, HttpError, jsonBody, requireHousehold } from "@/lib/server";
import { transactionInput } from "@/lib/validation";
import { householdDate, parseMoney } from "@/lib/finance";

export const POST = api(async (request) => {
  const { household, user } = await requireHousehold();
  const input = transactionInput.parse(await jsonBody(request));
  if (input.date > householdDate(household.timezone))
    throw new HttpError(
      400,
      "Use today or an earlier date. Scheduled transactions are coming with bills.",
    );
  await db.transaction(async (tx) => {
    await tx
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(
        and(
          eq(bankAccounts.householdId, household.id),
          inArray(bankAccounts.id, [
            input.accountId,
            ...(input.kind === "transfer" && input.destinationAccountId
              ? [input.destinationAccountId]
              : []),
          ]),
        ),
      )
      .orderBy(asc(bankAccounts.id))
      .for("update");
    const [source] = await tx
      .select()
      .from(bankAccounts)
      .where(
        and(
          eq(bankAccounts.id, input.accountId),
          eq(bankAccounts.householdId, household.id),
        ),
      );
    if (!source) throw new HttpError(404, "Account not found.");
    const amount = parseMoney(input.amount);
    const base = {
      householdId: household.id,
      date: input.date,
      payee: input.payee,
      createdBy: user.id,
    };
    if (input.kind === "transfer") {
      const [destination] = await tx
        .select()
        .from(bankAccounts)
        .where(
          and(
            eq(bankAccounts.id, input.destinationAccountId!),
            eq(bankAccounts.householdId, household.id),
          ),
        );
      if (!destination)
        throw new HttpError(404, "Destination account not found.");
      const transferId = randomUUID();
      await tx.insert(transactions).values([
        {
          ...base,
          id: randomUUID(),
          accountId: source.id,
          kind: "transfer",
          category: "Transfer",
          amountCents: -amount,
          transferId,
        },
        {
          ...base,
          id: randomUUID(),
          accountId: destination.id,
          kind: "transfer",
          category: "Transfer",
          amountCents: amount,
          transferId,
        },
      ]);
    } else {
      await tx.insert(transactions).values({
        ...base,
        id: randomUUID(),
        accountId: source.id,
        kind: input.kind,
        category: input.kind === "income" ? "Income" : input.category,
        amountCents: input.kind === "expense" ? -amount : amount,
      });
    }
  });
  return { ok: true };
});
