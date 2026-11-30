import { createHash, randomUUID } from "node:crypto";
import { and, eq, gt, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  bankAccountLinks,
  bankAccounts,
  bankConnections,
  bankImportSnapshots,
  transactions,
} from "@/db/schema";
import { bankSnapshotContext, checkBankConnection } from "./bank-connections";
import { decryptBankAccess } from "./bank-crypto";
import { HttpError } from "./http-error";
import { simplefinAccountRef, type SimplefinFeed } from "./simplefin";
import {
  buildSimplefinImportRows,
  planSimplefinImport,
} from "./simplefin-import-plan";

const MAX_ROWS = 500;
const refSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const simplefinPreviewInput = z.object({
  providerAccountRef: refSchema,
  accountId: z.uuid(),
  startDate: z.iso.date(),
});
export const simplefinCommitInput = simplefinPreviewInput.extend({
  digest: refSchema,
  choices: z
    .array(
      z.object({
        ref: refSchema,
        kind: z.enum(["income", "expense", "transfer"]),
        category: z.string().trim().min(1).max(60).optional(),
      }),
    )
    .max(MAX_ROWS),
});
type PreviewInput = z.infer<typeof simplefinPreviewInput>;
type CommitInput = z.infer<typeof simplefinCommitInput>;
type Reader = Pick<typeof db, "select">;

export async function listBankAccountLinks(householdId: string) {
  return db
    .select({
      connectionId: bankAccountLinks.connectionId,
      providerAccountRef: bankAccountLinks.providerAccountRef,
      accountId: bankAccountLinks.accountId,
      startDate: bankAccountLinks.startDate,
    })
    .from(bankAccountLinks)
    .where(eq(bankAccountLinks.householdId, householdId));
}

function requireActive(
  connection: typeof bankConnections.$inferSelect | undefined,
) {
  if (!connection) throw new HttpError(404, "Connection not found.");
  if (!connection.encryptedAccessUrl || connection.status === "disconnected")
    throw new HttpError(
      409,
      "Connect SimpleFIN before importing from this account.",
    );
  return connection;
}

function connectionScope(householdId: string, connectionId: string) {
  return and(
    eq(bankConnections.householdId, householdId),
    eq(bankConnections.id, connectionId),
  );
}

async function importTarget(
  reader: Reader,
  householdId: string,
  connectionId: string,
  input: PreviewInput,
) {
  const [account] = await reader
    .select()
    .from(bankAccounts)
    .where(
      and(
        eq(bankAccounts.householdId, householdId),
        eq(bankAccounts.id, input.accountId),
      ),
    );
  if (!account) throw new HttpError(404, "Ledger account not found.");
  if (
    account.source === "sample" ||
    account.currency !== "USD" ||
    account.type === "cash"
  )
    throw new HttpError(
      400,
      "Choose an existing USD bank, credit card, or loan account.",
    );
  const links = await reader
    .select()
    .from(bankAccountLinks)
    .where(
      and(
        eq(bankAccountLinks.householdId, householdId),
        or(
          eq(bankAccountLinks.providerAccountRef, input.providerAccountRef),
          eq(bankAccountLinks.accountId, account.id),
        ),
      ),
    );
  const [link] = links;
  if (
    links.length > 1 ||
    (link &&
      (link.connectionId !== connectionId ||
        link.providerAccountRef !== input.providerAccountRef ||
        link.accountId !== account.id ||
        link.startDate !== input.startDate))
  ) {
    throw new HttpError(
      409,
      "This bank or ledger account already has a different link or start date.",
    );
  }
  return link;
}

async function snapshot(
  reader: Reader,
  householdId: string,
  connectionId: string,
) {
  const [cached] = await reader
    .select()
    .from(bankImportSnapshots)
    .where(
      and(
        eq(bankImportSnapshots.householdId, householdId),
        eq(bankImportSnapshots.connectionId, connectionId),
        gt(bankImportSnapshots.expiresAt, new Date()),
      ),
    );
  return cached;
}

type ImportSnapshot = typeof bankImportSnapshots.$inferSelect;
async function buildReview(
  reader: Reader,
  householdId: string,
  input: PreviewInput,
  cached: ImportSnapshot,
  linked: boolean,
) {
  const feed = JSON.parse(
    decryptBankAccess(
      cached.encryptedFeed,
      bankSnapshotContext(householdId, cached.connectionId),
    ),
  ) as SimplefinFeed;
  if (
    !feed.accounts.some(
      (account) =>
        account.currency === "USD" &&
        simplefinAccountRef(account.providerKey) === input.providerAccountRef,
    )
  )
    throw new HttpError(
      409,
      "That USD account is unavailable in the latest SimpleFIN response.",
    );
  if (
    (!linked && input.startDate < feed.from) ||
    input.startDate > feed.through
  )
    throw new HttpError(
      400,
      "Choose an import start date within the latest 30-day window.",
    );
  const entries = feed.entries.filter(
    (entry) =>
      entry.providerRef === input.providerAccountRef &&
      entry.date >= input.startDate &&
      entry.amountCents !== 0,
  );
  if (entries.length > MAX_ROWS)
    throw new HttpError(
      422,
      "This account returned more than 500 entries in the review window. Use CSV import or choose a later start date for a new link.",
    );

  const existing = await reader
    .select({
      simplefinId: transactions.simplefinId,
      date: transactions.date,
      amountCents: transactions.amountCents,
      payee: transactions.payee,
      voidedAt: transactions.voidedAt,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.householdId, householdId),
        eq(transactions.accountId, input.accountId),
      ),
    )
    .orderBy(transactions.date, transactions.id);

  const rows = buildSimplefinImportRows(entries, existing);
  const digest = createHash("sha256")
    .update(
      JSON.stringify([
        cached.encryptedFeed,
        input.providerAccountRef,
        input.accountId,
        input.startDate,
        linked,
        rows,
      ]),
    )
    .digest("hex");
  return {
    digest,
    from: feed.from > input.startDate ? feed.from : input.startDate,
    through: feed.through,
    rows,
  };
}

export async function previewSimplefinImport(
  householdId: string,
  connectionId: string,
  input: PreviewInput,
) {
  const [initial] = await db
    .select()
    .from(bankConnections)
    .where(connectionScope(householdId, connectionId));
  const connection = requireActive(initial);
  await importTarget(db, householdId, connectionId, input);
  const accounts = Array.isArray(connection.accountSnapshot)
    ? (connection.accountSnapshot as SimplefinFeed["accounts"])
    : [];
  if (
    !accounts.some(
      (account) =>
        account.currency === "USD" &&
        simplefinAccountRef(account.providerKey) === input.providerAccountRef,
    )
  )
    throw new HttpError(
      400,
      "Choose a USD account from the connection preview.",
    );

  if (!(await snapshot(db, householdId, connectionId))) {
    const result = await checkBankConnection(connectionId, householdId, {
      includeActivity: true,
    });
    if (result.status === "disconnected")
      throw new HttpError(
        409,
        "Connect SimpleFIN before importing from this account.",
      );
    if (result.status !== "connected")
      throw new HttpError(
        502,
        result.message ??
          "SimpleFIN reported a problem. Check the connection before importing.",
      );
  }

  return db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(bankConnections)
      .where(connectionScope(householdId, connectionId))
      .for("share");
    if (requireActive(current).status !== "connected")
      throw new HttpError(
        409,
        "A complete SimpleFIN response is required for import.",
      );
    const cached = await snapshot(tx, householdId, connectionId);
    if (!cached)
      throw new HttpError(409, "The SimpleFIN preview expired. Preview again.");
    const link = await importTarget(tx, householdId, connectionId, input);
    return buildReview(tx, householdId, input, cached, !!link);
  });
}

export async function commitSimplefinImport(
  householdId: string,
  connectionId: string,
  userId: string,
  input: CommitInput,
) {
  return db.transaction(async (tx) => {
    const [connection] = await tx
      .select()
      .from(bankConnections)
      .where(connectionScope(householdId, connectionId))
      .for("update");
    if (requireActive(connection).status !== "connected")
      throw new HttpError(
        409,
        "A complete SimpleFIN response is required for import.",
      );
    // Match CSV/manual writers' account lock before checking for overlaps or adding entries.
    const [account] = await tx
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(
        and(
          eq(bankAccounts.householdId, householdId),
          eq(bankAccounts.id, input.accountId),
        ),
      )
      .for("update");
    if (!account) throw new HttpError(404, "Ledger account not found.");
    const link = await importTarget(tx, householdId, connectionId, input);
    const cached = await snapshot(tx, householdId, connectionId);
    if (!cached)
      throw new HttpError(409, "The SimpleFIN preview expired. Preview again.");
    const review = await buildReview(tx, householdId, input, cached, !!link);
    const imported = new Set(
      review.rows
        .filter((row) => row.status === "imported")
        .map((row) => row.ref),
    );
    if (link && input.choices.every((choice) => imported.has(choice.ref)))
      return { inserted: 0, linked: false };
    if (input.digest !== review.digest)
      throw new HttpError(
        409,
        "The account or bank activity changed. Preview again before importing.",
      );

    let plan;
    try {
      plan = planSimplefinImport(review.rows, input.choices);
    } catch (error) {
      throw new HttpError(
        400,
        error instanceof Error
          ? error.message
          : "Review the transactions before importing.",
      );
    }

    if (!link) {
      const [created] = await tx
        .insert(bankAccountLinks)
        .values({
          id: randomUUID(),
          householdId,
          connectionId,
          providerAccountRef: input.providerAccountRef,
          accountId: input.accountId,
          startDate: input.startDate,
          createdBy: userId,
        })
        .onConflictDoNothing()
        .returning({ id: bankAccountLinks.id });
      if (!created)
        throw new HttpError(
          409,
          "This bank or ledger account was linked elsewhere. Reload the settings.",
        );
    }

    if (plan.length)
      await tx.insert(transactions).values(
        plan.map(({ row, kind, category }) => ({
          id: randomUUID(),
          householdId,
          accountId: input.accountId,
          createdBy: userId,
          date: row.date,
          payee: row.description.slice(0, 120),
          amountCents: row.amountCents,
          simplefinId: row.ref,
          kind,
          category,
        })),
      );
    return { inserted: plan.length, linked: !link };
  });
}
