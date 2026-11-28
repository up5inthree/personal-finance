import { createHash, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bankAccounts, importBatches, transactions } from "@/db/schema";
import { householdDate } from "./finance";
import { HttpError } from "./http-error";
import {
  csvChoiceSchema,
  csvInputSchema,
  matchCsvRows,
  MAX_CSV_ROWS,
  normalizeCsv,
  planCsvImport,
  type CsvInput,
  type CsvPreview,
} from "./csv";

export const csvCommitSchema = csvInputSchema.extend({
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  reviewed: z.literal(true, { error: "Confirm that you reviewed the import." }),
  choices: z.array(csvChoiceSchema).min(1).max(MAX_CSV_ROWS),
});
const sha = (value: string) => createHash("sha256").update(value).digest("hex");
type Reader = Pick<typeof db, "select">;
export async function getCsvPreview(
  connection: Reader,
  input: CsvInput,
  householdId: string,
  timezone: string,
): Promise<CsvPreview> {
  const [account] = await connection
    .select()
    .from(bankAccounts)
    .where(
      and(
        eq(bankAccounts.id, input.accountId),
        eq(bankAccounts.householdId, householdId),
      ),
    );
  if (!account) throw new HttpError(404, "Account not found.");
  if (account.source === "sample")
    throw new HttpError(
      400,
      "Clear sample accounts and add your own account before importing.",
    );
  if (account.currency !== "USD")
    throw new HttpError(400, "Only USD accounts can be imported.");
  let normalized;
  try {
    normalized = normalizeCsv(input, householdDate(timezone));
  } catch (error) {
    throw new HttpError(
      400,
      error instanceof Error ? error.message : "Unable to read this CSV.",
    );
  }
  const fileHash = sha(input.csv);
  const [batch] = await connection
    .select({ id: importBatches.id })
    .from(importBatches)
    .where(
      and(
        eq(importBatches.accountId, input.accountId),
        eq(importBatches.householdId, householdId),
        eq(importBatches.fileHash, fileHash),
      ),
    );
  const existing = await connection
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.accountId, input.accountId),
        eq(transactions.householdId, householdId),
      ),
    );
  const rows = matchCsvRows(normalized, existing);
  return {
    rows,
    alreadyImported: !!batch,
    batchId: batch?.id,
    digest: sha(
      JSON.stringify({
        accountId: input.accountId,
        fileHash,
        mapping: input.mapping,
        rows: rows.map((row) => ({
          row: row.row,
          identity: row.identity,
          status: row.status,
          matches: row.matches,
          errors: row.errors,
        })),
        batchId: batch?.id,
      }),
    ),
  };
}

export async function commitCsv(
  input: z.infer<typeof csvCommitSchema>,
  householdId: string,
  timezone: string,
  userId: string,
) {
  return db.transaction(async (tx) => {
    // Serialize imports for one account, including different overlapping files.
    const locked = await tx.execute(
      sql`SELECT id FROM ${bankAccounts} WHERE id = ${input.accountId} AND household_id = ${householdId} FOR UPDATE`,
    );
    if (!locked.rowCount) throw new HttpError(404, "Account not found.");
    const preview = await getCsvPreview(tx, input, householdId, timezone);
    if (preview.alreadyImported)
      return {
        batchId: preview.batchId!,
        inserted: 0,
        skipped: preview.rows.length,
        alreadyImported: true,
      };
    if (preview.digest !== input.digest)
      throw new HttpError(
        409,
        "Account activity changed since your preview. Preview again and review the latest matches.",
      );
    let plan;
    try {
      plan = planCsvImport(preview.rows, input.choices);
    } catch (error) {
      throw new HttpError(
        400,
        error instanceof Error
          ? error.message
          : "Review each row before importing.",
      );
    }
    const batchId = randomUUID();
    await tx.insert(importBatches).values({
      id: batchId,
      householdId,
      accountId: input.accountId,
      fileHash: sha(input.csv),
      filename: input.filename.split(/[\\/]/).pop()!.slice(0, 150),
      mapping: input.mapping,
      inserted: plan.selected.length,
      skipped: plan.skipped,
      importedBy: userId,
    });
    // Keep parameter counts bounded for large files while retaining one atomic transaction.
    for (let offset = 0; offset < plan.selected.length; offset += 250) {
      await tx.insert(transactions).values(
        plan.selected
          .slice(offset, offset + 250)
          .map(({ row, kind, category }) => ({
            id: randomUUID(),
            householdId,
            accountId: input.accountId,
            date: row.date,
            payee: row.payee,
            amountCents: row.amountCents,
            kind,
            category,
            importBatchId: batchId,
            csvSourceId: row.sourceId,
            csvFingerprint: row.identity,
            createdBy: userId,
          })),
      );
    }
    return {
      batchId,
      inserted: plan.selected.length,
      skipped: plan.skipped,
      alreadyImported: false,
    };
  });
}
