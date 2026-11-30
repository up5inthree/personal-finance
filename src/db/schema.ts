import {
  pgTable,
  text,
  boolean,
  timestamp,
  bigint,
  date,
  index,
  integer,
  jsonb,
  uniqueIndex,
} from "drizzle-orm/pg-core";

const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
export const user = pgTable("auth_user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const session = pgTable("auth_session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});
export const account = pgTable("auth_account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", {
    withTimezone: true,
  }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
    withTimezone: true,
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const verification = pgTable("auth_verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const households = pgTable("households", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  timezone: text("timezone").notNull().default("America/New_York"),
  createdAt: createdAt(),
});
export const memberships = pgTable("memberships", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  householdId: text("household_id")
    .notNull()
    .references(() => households.id, { onDelete: "cascade" }),
  role: text("role").$type<"owner" | "member">().notNull(),
});
export const invitations = pgTable("invitations", {
  id: text("id").primaryKey(),
  householdId: text("household_id")
    .notNull()
    .references(() => households.id, { onDelete: "cascade" }),
  email: text("email").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
});
export const bankAccounts = pgTable(
  "bank_accounts",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    institution: text("institution").notNull(),
    type: text("type")
      .$type<"checking" | "savings" | "credit" | "loan" | "cash">()
      .notNull(),
    ownership: text("ownership")
      .$type<"joint" | "mine" | "partner">()
      .notNull()
      .default("joint"),
    openingBalanceCents: bigint("opening_balance_cents", {
      mode: "number",
    }).notNull(),
    currency: text("currency").notNull().default("USD"),
    source: text("source").notNull().default("manual"),
    createdAt: createdAt(),
  },
  (t) => [index("bank_accounts_household_idx").on(t.householdId)],
);
export const importBatches = pgTable(
  "import_batches",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => bankAccounts.id, { onDelete: "restrict" }),
    fileHash: text("file_hash").notNull(),
    filename: text("filename").notNull(),
    mapping: jsonb("mapping").notNull(),
    inserted: integer("inserted").notNull(),
    skipped: integer("skipped").notNull(),
    importedBy: text("imported_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("import_batches_account_file_idx").on(t.accountId, t.fileHash),
  ],
);

export const transactions = pgTable(
  "transactions",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    accountId: text("account_id")
      .notNull()
      .references(() => bankAccounts.id, { onDelete: "restrict" }),
    date: date("date").notNull(),
    payee: text("payee").notNull(),
    category: text("category").notNull(),
    kind: text("kind").$type<"income" | "expense" | "transfer">().notNull(),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    transferId: text("transfer_id"),
    importBatchId: text("import_batch_id").references(() => importBatches.id, {
      onDelete: "restrict",
    }),
    csvSourceId: text("csv_source_id"),
    csvFingerprint: text("csv_fingerprint"),
    simplefinId: text("simplefin_id"),
    notes: text("notes").notNull().default(""),
    revision: integer("revision").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    index("transactions_household_date_idx").on(t.householdId, t.date),
    uniqueIndex("transactions_account_csv_id_idx").on(
      t.accountId,
      t.csvSourceId,
    ),
    index("transactions_account_csv_fingerprint_idx").on(
      t.accountId,
      t.csvFingerprint,
    ),
    uniqueIndex("transactions_account_simplefin_id_idx").on(
      t.accountId,
      t.simplefinId,
    ),
  ],
);
export const transactionSplits = pgTable(
  "transaction_splits",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
  },
  (t) => [
    index("transaction_splits_household_idx").on(
      t.householdId,
      t.transactionId,
    ),
  ],
);
export const transactionEdits = pgTable(
  "transaction_edits",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    changedBy: text("changed_by")
      .notNull()
      .references(() => user.id),
    action: text("action").notNull(),
    before: jsonb("before").notNull(),
    after: jsonb("after").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("transaction_edits_household_idx").on(t.householdId, t.transactionId),
  ],
);
export const bankConnections = pgTable(
  "bank_connections",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    provider: text("provider").notNull().default("simplefin"),
    encryptedAccessUrl: text("encrypted_access_url"),
    credentialHash: text("credential_hash"),
    setupTokenHash: text("setup_token_hash").notNull(),
    status: text("status").notNull(),
    lastError: text("last_error"),
    providerErrors: jsonb("provider_errors")
      .$type<string[]>()
      .notNull()
      .default([]),
    accountSnapshot: jsonb("account_snapshot").notNull().default([]),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    lastCheckedAt: timestamp("last_checked_at", { withTimezone: true }),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("bank_connections_setup_token_idx").on(
      t.householdId,
      t.setupTokenHash,
    ),
    uniqueIndex("bank_connections_credential_idx").on(
      t.householdId,
      t.credentialHash,
    ),
  ],
);
export const bankAccountLinks = pgTable(
  "bank_account_links",
  {
    id: text("id").primaryKey(),
    householdId: text("household_id")
      .notNull()
      .references(() => households.id, { onDelete: "cascade" }),
    connectionId: text("connection_id")
      .notNull()
      .references(() => bankConnections.id, { onDelete: "cascade" }),
    providerAccountRef: text("provider_account_ref").notNull(),
    accountId: text("account_id")
      .notNull()
      .references(() => bankAccounts.id, { onDelete: "restrict" }),
    startDate: date("start_date").notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("bank_account_links_provider_idx").on(
      t.householdId,
      t.providerAccountRef,
    ),
    uniqueIndex("bank_account_links_account_idx").on(t.accountId),
    index("bank_account_links_connection_idx").on(t.connectionId),
  ],
);
export const bankImportSnapshots = pgTable("bank_import_snapshots", {
  connectionId: text("connection_id")
    .primaryKey()
    .references(() => bankConnections.id, { onDelete: "cascade" }),
  householdId: text("household_id")
    .notNull()
    .references(() => households.id, { onDelete: "cascade" }),
  encryptedFeed: text("encrypted_feed").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
});
