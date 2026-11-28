import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  bankAccounts,
  transactions,
  transactionSplits,
  transactionEdits,
} from "@/db/schema";
import { householdDate } from "./finance";
import { HttpError } from "./http-error";
import {
  planTransactionEdit,
  type EditTransactionInput,
} from "./transaction-edit";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
async function lockedGroup(
  tx: Tx,
  id: string,
  householdId: string,
  revision: number,
  removed = false,
) {
  const [initial] = await tx
    .select()
    .from(transactions)
    .where(
      and(eq(transactions.id, id), eq(transactions.householdId, householdId)),
    );
  if (!initial) throw new HttpError(404, "Transaction not found.");
  const candidates = await tx
    .select({ accountId: transactions.accountId })
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, householdId),
        initial.transferId
          ? eq(transactions.transferId, initial.transferId)
          : eq(transactions.id, id),
      ),
    );
  await tx
    .select({ id: bankAccounts.id })
    .from(bankAccounts)
    .where(
      and(
        eq(bankAccounts.householdId, householdId),
        inArray(
          bankAccounts.id,
          candidates.map((t) => t.accountId),
        ),
      ),
    )
    .orderBy(asc(bankAccounts.id))
    .for("update");
  const group = await tx
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, householdId),
        initial.transferId
          ? eq(transactions.transferId, initial.transferId)
          : eq(transactions.id, id),
      ),
    )
    .orderBy(asc(transactions.id))
    .for("update");
  const row = group.find((t) => t.id === id)!;
  if (!row) throw new HttpError(404, "Transaction not found.");
  if (row.revision !== revision || !!row.voidedAt !== removed)
    throw new HttpError(
      409,
      "This transaction changed. Close this window, refresh, and reopen it before making changes.",
    );
  if (
    initial.transferId &&
    (group.length !== 2 ||
      group.some((t) => t.kind !== "transfer" || !!t.voidedAt !== removed) ||
      group[0].amountCents + group[1].amountCents !== 0 ||
      group[0].accountId === group[1].accountId)
  )
    throw new HttpError(
      409,
      "This transfer needs reconciliation before it can be changed.",
    );
  return { row, group };
}
export async function editTransaction(
  id: string,
  householdId: string,
  userId: string,
  timezone: string,
  input: EditTransactionInput,
) {
  if (input.date > householdDate(timezone))
    throw new HttpError(400, "Use today or an earlier date.");
  return db.transaction(async (tx) => {
    const { row, group } = await lockedGroup(
      tx,
      id,
      householdId,
      input.revision,
    );
    let planned;
    try {
      planned = planTransactionEdit(row, input);
    } catch (error) {
      throw new HttpError(
        400,
        error instanceof Error ? error.message : "Invalid transaction change.",
      );
    }
    const beforeSplits = await tx
      .select()
      .from(transactionSplits)
      .where(
        and(
          eq(transactionSplits.householdId, householdId),
          eq(transactionSplits.transactionId, id),
        ),
      );
    for (const member of group) {
      const values = {
        payee: input.payee,
        date: input.date,
        category: planned.category,
        notes: input.notes,
        kind: planned.kind,
        amountCents:
          member.id === id ? planned.amountCents : -planned.amountCents,
        revision: member.revision + 1,
        updatedAt: new Date(),
      };
      await tx
        .update(transactions)
        .set(values)
        .where(
          and(
            eq(transactions.id, member.id),
            eq(transactions.householdId, householdId),
          ),
        );
      await tx.insert(transactionEdits).values({
        id: randomUUID(),
        householdId,
        transactionId: member.id,
        changedBy: userId,
        action: "updated",
        before: { ...member, splits: member.id === id ? beforeSplits : [] },
        after: {
          ...member,
          ...values,
          splits: member.id === id ? planned.splits : [],
        },
      });
    }
    await tx
      .delete(transactionSplits)
      .where(
        and(
          eq(transactionSplits.householdId, householdId),
          eq(transactionSplits.transactionId, id),
        ),
      );
    if (planned.splits.length)
      await tx.insert(transactionSplits).values(
        planned.splits.map((s) => ({
          ...s,
          id: randomUUID(),
          householdId,
          transactionId: id,
        })),
      );
    return { ok: true, revision: row.revision + 1 };
  });
}
export async function setTransactionRemoved(
  id: string,
  householdId: string,
  userId: string,
  revision: number,
  restore: boolean,
) {
  return db.transaction(async (tx) => {
    const { row, group } = await lockedGroup(
      tx,
      id,
      householdId,
      revision,
      restore,
    );
    for (const member of group) {
      const values = {
        voidedAt: restore ? null : new Date(),
        updatedAt: new Date(),
        revision: member.revision + 1,
      };
      await tx
        .update(transactions)
        .set(values)
        .where(
          and(
            eq(transactions.id, member.id),
            eq(transactions.householdId, householdId),
          ),
        );
      await tx.insert(transactionEdits).values({
        id: randomUUID(),
        householdId,
        transactionId: member.id,
        changedBy: userId,
        action: restore ? "restored" : "removed",
        before: member,
        after: { ...member, ...values },
      });
    }
    return { ok: true, revision: row.revision + 1, count: group.length };
  });
}
