import { cache } from "react";
import { desc, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { bankAccounts, transactions, transactionSplits } from "@/db/schema";
import { getHousehold } from "./server";
import { householdDate, summarize } from "./finance";

export const getFinance = cache(async () => {
  const current = await getHousehold();
  if (!current) redirect("/login");
  const [accounts, allRows, splits] = await Promise.all([
    db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.householdId, current.household.id))
      .orderBy(bankAccounts.createdAt),
    db
      .select()
      .from(transactions)
      .where(eq(transactions.householdId, current.household.id))
      .orderBy(desc(transactions.date), desc(transactions.createdAt)),
    db
      .select()
      .from(transactionSplits)
      .where(eq(transactionSplits.householdId, current.household.id)),
  ]);
  const byTransaction = new Map<
    string,
    { category: string; amountCents: number }[]
  >();
  for (const split of splits) {
    const entry = { category: split.category, amountCents: split.amountCents };
    const existing = byTransaction.get(split.transactionId);
    if (existing) existing.push(entry);
    else byTransaction.set(split.transactionId, [entry]);
  }
  const enriched = allRows.map((row) => ({
    ...row,
    splits: byTransaction.get(row.id) ?? [],
  }));
  const rows = enriched.filter((row) => !row.voidedAt);
  const removedRows = enriched.filter((row) => !!row.voidedAt);
  const today = householdDate(current.household.timezone);
  const summary = summarize(accounts, rows, today.slice(0, 7));
  return {
    ...current,
    accounts,
    rows,
    removedRows,
    today,
    summary,
    isSample: accounts.some((a) => a.source === "sample"),
  };
});
