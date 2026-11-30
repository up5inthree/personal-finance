import { createHash, randomUUID } from "node:crypto";
import { and, desc, eq, lte, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { bankConnections, bankImportSnapshots, households } from "@/db/schema";
import {
  bankEncryptionKey,
  decryptBankAccess,
  encryptBankAccess,
} from "./bank-crypto";
import {
  claimSimplefinToken,
  claimUrlFromToken,
  fetchSimplefinAccounts,
  fetchSimplefinFeed,
  simplefinAccountRef,
  simplefinActivityPreview,
  SimplefinError,
  simplefinMessage,
  type SimplefinAccount,
  type SimplefinActivityPreview,
  type SimplefinTransport,
} from "./simplefin";
import { HttpError } from "./http-error";

const sha = (v: string) => createHash("sha256").update(v).digest("hex");
const CHECK_INTERVAL = 60 * 60_000;
export function bankSnapshotContext(householdId: string, connectionId: string) {
  return `simplefin-import:${householdId}:${connectionId}`;
}
type BankRow = typeof bankConnections.$inferSelect;
export type BankConnectionView = {
  id: string;
  label: string;
  status: string;
  hasCredentials: boolean;
  lastCheckedAt: string | null;
  nextCheckAt: string | null;
  message: string | null;
  providerErrors: string[];
  accounts: (Omit<SimplefinAccount, "providerKey"> & { ref: string })[];
};
function view(row: BankRow): BankConnectionView {
  const accounts = Array.isArray(row.accountSnapshot)
    ? (row.accountSnapshot as SimplefinAccount[])
    : [];
  return {
    id: row.id,
    label: row.label,
    status: row.status,
    hasCredentials: !!row.encryptedAccessUrl,
    lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null,
    nextCheckAt: row.lastAttemptAt
      ? new Date(row.lastAttemptAt.getTime() + CHECK_INTERVAL).toISOString()
      : null,
    message: simplefinMessage(row.lastError),
    providerErrors: row.providerErrors,
    accounts: accounts.map(
      ({
        providerKey,
        name,
        institution,
        currency,
        balanceCents,
        balanceAsOf,
      }) => ({
        ref: simplefinAccountRef(providerKey),
        name,
        institution,
        currency,
        balanceCents,
        balanceAsOf,
      }),
    ),
  };
}
export async function listBankConnections(householdId: string) {
  const rows = await db
    .select()
    .from(bankConnections)
    .where(eq(bankConnections.householdId, householdId))
    .orderBy(desc(bankConnections.createdAt));
  return rows.map(view);
}
type Context = { householdId: string; userId: string };
type Options = { transport?: SimplefinTransport; now?: Date };
export async function checkBankConnection(
  id: string,
  householdId: string,
  options: Options & { includeActivity?: boolean } = {},
): Promise<BankConnectionView & { activity?: SimplefinActivityPreview }> {
  const key = bankEncryptionKey(),
    now = options.now ?? new Date();
  const row = await db.transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(bankConnections)
      .where(
        and(
          eq(bankConnections.id, id),
          eq(bankConnections.householdId, householdId),
        ),
      )
      .for("update");
    if (!current) throw new HttpError(404, "Connection not found.");
    if (!current.encryptedAccessUrl || current.status === "disconnected")
      throw new HttpError(409, "Reconnect using a new SimpleFIN setup token.");
    if (
      current.lastAttemptAt &&
      now.getTime() - current.lastAttemptAt.getTime() < CHECK_INTERVAL
    )
      throw new HttpError(
        429,
        `This connection can be checked once per hour. Try again in about ${Math.ceil((current.lastAttemptAt.getTime() + CHECK_INTERVAL - now.getTime()) / 60_000)} minutes.`,
      );
    await tx
      .update(bankConnections)
      .set({ lastAttemptAt: now, status: "checking" })
      .where(eq(bankConnections.id, id));
    await tx
      .delete(bankImportSnapshots)
      .where(
        and(
          eq(bankImportSnapshots.connectionId, id),
          lte(bankImportSnapshots.expiresAt, now),
        ),
      );
    return current;
  });
  let activity: SimplefinActivityPreview | undefined;
  try {
    const access = decryptBankAccess(
      row.encryptedAccessUrl!,
      `${householdId}:${id}`,
      key,
    );
    const feed = options.includeActivity
      ? await fetchSimplefinFeed(access, now, options.transport)
      : null;
    const result =
      feed ?? (await fetchSimplefinAccounts(access, options.transport));
    const snapshot =
      feed && !feed.errors.length
        ? {
            connectionId: id,
            householdId,
            encryptedFeed: encryptBankAccess(
              JSON.stringify(feed),
              bankSnapshotContext(householdId, id),
              key,
            ),
            expiresAt: new Date(now.getTime() + CHECK_INTERVAL),
          }
        : null;
    const saved = await db.transaction(async (tx) => {
      // Disconnect and snapshot creation share the connection row lock.
      const [current] = await tx
        .update(bankConnections)
        .set({
          accountSnapshot: result.accounts,
          providerErrors: result.errors,
          status: result.errors.length ? "needs_attention" : "connected",
          lastError: null,
          lastCheckedAt: now,
        })
        .where(
          and(
            eq(bankConnections.id, id),
            eq(bankConnections.householdId, householdId),
            eq(bankConnections.status, "checking"),
            eq(bankConnections.lastAttemptAt, now),
          ),
        )
        .returning({ id: bankConnections.id });
      if (!current) return false;
      if (snapshot)
        await tx
          .insert(bankImportSnapshots)
          .values(snapshot)
          .onConflictDoUpdate({
            target: bankImportSnapshots.connectionId,
            set: {
              encryptedFeed: snapshot.encryptedFeed,
              expiresAt: snapshot.expiresAt,
            },
          });
      return true;
    });
    if (saved && feed) activity = simplefinActivityPreview(feed);
  } catch (error) {
    await db
      .update(bankConnections)
      .set({
        status: "needs_attention",
        lastError: error instanceof SimplefinError ? error.code : "unavailable",
      })
      .where(
        and(
          eq(bankConnections.id, id),
          eq(bankConnections.householdId, householdId),
          eq(bankConnections.status, "checking"),
          eq(bankConnections.lastAttemptAt, now),
        ),
      );
  }
  const [updated] = await db
    .select()
    .from(bankConnections)
    .where(
      and(
        eq(bankConnections.id, id),
        eq(bankConnections.householdId, householdId),
      ),
    );
  if (!updated) throw new HttpError(404, "Connection not found.");
  return {
    ...view(updated),
    ...(updated.encryptedAccessUrl &&
    updated.status !== "disconnected" &&
    activity
      ? { activity }
      : {}),
  };
}
export async function connectSimplefin(
  context: Context,
  label: string,
  token: string,
  options: Options = {},
) {
  const key = bankEncryptionKey();
  const tokenHash = sha(claimUrlFromToken(token));
  const id = await db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM ${households} WHERE id = ${context.householdId} FOR UPDATE`,
    );
    const [existing] = await tx
      .select()
      .from(bankConnections)
      .where(
        and(
          eq(bankConnections.householdId, context.householdId),
          eq(bankConnections.setupTokenHash, tokenHash),
        ),
      );
    if (existing) {
      if (existing.encryptedAccessUrl && existing.status !== "disconnected")
        return existing.id;
      throw new HttpError(
        409,
        "This setup token was already attempted. Disable it in SimpleFIN and create a new token.",
      );
    }
    const active = await tx
      .select({ id: bankConnections.id })
      .from(bankConnections)
      .where(
        and(
          eq(bankConnections.householdId, context.householdId),
          ne(bankConnections.status, "disconnected"),
        ),
      );
    if (active.length >= 5)
      throw new HttpError(
        409,
        "Disconnect an unused connection before adding another.",
      );
    const freshId = randomUUID();
    await tx.insert(bankConnections).values({
      id: freshId,
      householdId: context.householdId,
      label,
      setupTokenHash: tokenHash,
      status: "claiming",
      createdBy: context.userId,
    });
    return freshId;
  });
  const [current] = await db
    .select()
    .from(bankConnections)
    .where(
      and(
        eq(bankConnections.id, id),
        eq(bankConnections.householdId, context.householdId),
      ),
    );
  if (current.encryptedAccessUrl) return view(current);
  try {
    const access = await claimSimplefinToken(token, options.transport);
    await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT id FROM ${households} WHERE id = ${context.householdId} FOR UPDATE`,
      );
      const [fresh] = await tx
        .select()
        .from(bankConnections)
        .where(eq(bankConnections.id, id))
        .for("update");
      if (fresh.status === "disconnected")
        throw new HttpError(
          409,
          "The connection was disconnected while its token was being claimed. Revoke this token in SimpleFIN.",
        );
      const [duplicate] = await tx
        .select({ id: bankConnections.id })
        .from(bankConnections)
        .where(
          and(
            eq(bankConnections.householdId, context.householdId),
            eq(bankConnections.credentialHash, sha(access)),
          ),
        );
      if (duplicate) throw new SimplefinError("already_connected");
      await tx
        .update(bankConnections)
        .set({
          encryptedAccessUrl: encryptBankAccess(
            access,
            `${context.householdId}:${id}`,
            key,
          ),
          credentialHash: sha(access),
          status: "connected",
          lastError: null,
        })
        .where(eq(bankConnections.id, id));
    });
  } catch (error) {
    await db
      .update(bankConnections)
      .set({
        status: "needs_attention",
        lastError: error instanceof SimplefinError ? error.code : "unavailable",
      })
      .where(
        and(
          eq(bankConnections.id, id),
          ne(bankConnections.status, "disconnected"),
        ),
      );
    if (error instanceof HttpError) throw error;
    throw new HttpError(
      error instanceof SimplefinError && error.code === "invalid_token"
        ? 400
        : 502,
      error instanceof SimplefinError
        ? error.message
        : simplefinMessage("unavailable")!,
    );
  }
  const checked = await checkBankConnection(id, context.householdId, {
    ...options,
    includeActivity: true,
  });
  delete checked.activity;
  return checked;
}
export async function disconnectBankConnection(
  id: string,
  householdId: string,
) {
  const result = await db.transaction(async (tx) => {
    const [removed] = await tx
      .update(bankConnections)
      .set({
        status: "disconnected",
        encryptedAccessUrl: null,
        credentialHash: null,
        lastError: null,
        providerErrors: [],
      })
      .where(
        and(
          eq(bankConnections.id, id),
          eq(bankConnections.householdId, householdId),
        ),
      )
      .returning();
    if (removed)
      await tx
        .delete(bankImportSnapshots)
        .where(eq(bankImportSnapshots.connectionId, id));
    return removed;
  });
  if (!result) throw new HttpError(404, "Connection not found.");
  return view(result);
}
