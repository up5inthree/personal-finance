import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { bankAccounts, households, transactions } from "@/db/schema";
import { api, HttpError, requireHousehold } from "@/lib/server";
import { householdDate } from "@/lib/finance";

export const POST = api(async () => {
  const { household, user, role } = await requireHousehold();
  if (role !== "owner")
    throw new HttpError(403, "Only the owner can load sample data.");
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM ${households} WHERE id = ${household.id} FOR UPDATE`,
    );
    if (
      (
        await tx
          .select({ id: bankAccounts.id })
          .from(bankAccounts)
          .where(eq(bankAccounts.householdId, household.id))
      ).length
    )
      throw new HttpError(
        409,
        "Sample data is available only before adding your own accounts.",
      );
    const checking = randomUUID(),
      savings = randomUUID(),
      credit = randomUUID();
    await tx.insert(bankAccounts).values([
      {
        id: checking,
        householdId: household.id,
        name: "Everyday checking",
        institution: "Example Bank",
        type: "checking",
        openingBalanceCents: 425000,
        source: "sample",
      },
      {
        id: savings,
        householdId: household.id,
        name: "Rainy day fund",
        institution: "Example Bank",
        type: "savings",
        openingBalanceCents: 1250000,
        source: "sample",
      },
      {
        id: credit,
        householdId: household.id,
        name: "Everyday card",
        institution: "Example Credit",
        type: "credit",
        openingBalanceCents: -410000,
        source: "sample",
      },
    ]);
    const date = householdDate(household.timezone);
    const day = (n: number) =>
      date.slice(0, 8) +
      String(Math.min(n, Number(date.slice(-2)))).padStart(2, "0");
    const examples = [
      {
        accountId: checking,
        payee: "Paycheck",
        category: "Income",
        kind: "income" as const,
        amountCents: 640000,
        date: day(1),
      },
      {
        accountId: checking,
        payee: "Monthly rent",
        category: "Home",
        kind: "expense" as const,
        amountCents: -185000,
        date: day(2),
      },
      {
        accountId: credit,
        payee: "Neighborhood market",
        category: "Groceries",
        kind: "expense" as const,
        amountCents: -12684,
        date: day(3),
      },
      {
        accountId: credit,
        payee: "Sunday coffee",
        category: "Dining",
        kind: "expense" as const,
        amountCents: -1850,
        date: day(4),
      },
      {
        accountId: checking,
        payee: "Electric company",
        category: "Home",
        kind: "expense" as const,
        amountCents: -11240,
        date: day(5),
      },
      {
        accountId: credit,
        payee: "Corner table",
        category: "Dining",
        kind: "expense" as const,
        amountCents: -7640,
        date: day(6),
      },
      {
        accountId: checking,
        payee: "City transit",
        category: "Transport",
        kind: "expense" as const,
        amountCents: -4800,
        date: day(7),
      },
      {
        accountId: credit,
        payee: "Home essentials",
        category: "Shopping",
        kind: "expense" as const,
        amountCents: -8950,
        date: day(8),
      },
    ];
    await tx.insert(transactions).values(
      examples.map((row) => ({
        ...row,
        id: randomUUID(),
        householdId: household.id,
        createdBy: user.id,
      })),
    );
  });
  return { ok: true };
});

export const DELETE = api(async () => {
  const { household, role } = await requireHousehold();
  if (role !== "owner")
    throw new HttpError(403, "Only the owner can clear sample accounts.");
  await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM ${households} WHERE id = ${household.id} FOR UPDATE`,
    );
    const accounts = await tx
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.householdId, household.id))
      .orderBy(bankAccounts.id)
      .for("update");
    // Real accounts cannot be added while samples exist. Refuse mixed datasets defensively.
    if (accounts.some((a) => a.source !== "sample"))
      throw new HttpError(
        409,
        "Sample accounts cannot be cleared from a mixed dataset.",
      );
    await tx
      .delete(transactions)
      .where(eq(transactions.householdId, household.id));
    await tx
      .delete(bankAccounts)
      .where(eq(bankAccounts.householdId, household.id));
  });
  return { ok: true };
});
