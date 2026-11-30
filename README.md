# Together — household finance

A private finance app for two people. This is the first working increment of the [roadmap](ROADMAP.md), built with Next.js, TypeScript, PostgreSQL, Drizzle, and Better Auth. It uses an original responsive interface and does not copy code from Actual or Securo.

## What works now

- A controlled first-user setup and separate sign-ins for two household members.
- Expiring, single-use invitations tied to the partner's email address. Public sign-up is disabled.
- Manual checking, savings, cash, credit card, and loan accounts.
- Persisted manual income, expenses, and paired transfers, including credit card payments.
- Transaction corrections, notes, exact-cent category splits, recoverable removal, CSV export, and version checks for competing edits.
- Reviewed CSV imports with explicit column/date/amount mapping, transfer and refund classification, import history, and duplicate protection.
- A household dashboard, account balances, debt overview, category spending, and a searchable transaction list.
- Explicitly labeled sample data that can be cleared before adding real accounts.
- Local password recovery that revokes existing sessions.
- A SimpleFIN setup-token flow with encrypted credentials, previews of balances and posted activity, and reviewed imports into an existing ledger account.

Scheduled bank sync, ledger reconciliation, budget allocations, recurring bills, payoff scenarios, AI, crypto, and money-moving transfers remain future work. Bank activity is validated with fixtures.

## Local development

Requirements: Node.js 24, npm, Docker with Compose, and a free local PostgreSQL port (5432 by default). Use the existing checkout; cloud tasks already have an isolated workspace and do not need a Git worktree.

From the repository root:

```sh
npm ci
npm run setup:env
docker compose up -d db
npm run db:migrate
npm run dev
```

`setup:env` creates a private, ignored `.env` containing unique database and authentication secrets. It preserves existing values and appends a bank-data encryption key if that field is missing. In environments where the user's home directory is read-only, use `npm --cache /tmp/personal-finance-npm ci` for installation.

Use the app on local port 3000. On the setup screen, enter the `BOOTSTRAP_TOKEN` from your local `.env`, create your account, and choose a household name and timezone. Keep this token private; do not paste it into chat or commit it. The setup endpoint refuses to create another household after the first succeeds. Remove `BOOTSTRAP_TOKEN` from deployment configuration after completing setup and restart the app.

Under Settings, create an invitation using your partner's email address and share the complete generated link privately. It expires in 48 hours and works once. The link's credential is a URL fragment, so it is not sent as part of the page request. No email delivery service is needed.

The initial database contains no users, passwords, or financial records. The owner can choose sample data on the empty dashboard. Clear it from Accounts before adding real accounts; sample and real accounts cannot be mixed through the app.

### Starting balances and transactions

An opening balance is the balance **before** the transactions you intend to enter. It is not income. Do not enter historical transactions already included in an opening balance unless you adjust that balance to the appropriate earlier starting point.

Enter a positive amount owed when creating a credit card or loan; the app stores it as a negative balance. A negative opening amount represents an overdraft on a cash account or a credit on a debt account. Expenses decrease an account balance; income increases it. Choose Transfer / card payment to move money from checking to a card or savings account. This creates a linked debit and credit atomically and does not add spending or income.

Cash balances include savings and do not imply money is safe to spend. The dashboard's monthly figures describe the manually recorded data, not complete bank history. Monetary values are USD integer cents; unsupported precision and invalid dates are rejected.

### CSV imports

Open Transactions → Import CSV. Add a real manual account first, with its balance from **before** the history you intend to import. Sample accounts cannot receive personal CSV imports.

1. Choose the destination account and a UTF-8, comma-separated CSV with headers. The limit is 1 MB and 5,000 data rows per file; quoted commas, quotes, and multiline descriptions are supported.
2. Check the column mapping. Choose year-month-day or US month/day/year with a four-digit year. Use one signed amount column or separate non-negative debit/credit columns. For card exports where positive numbers represent purchases, select “money going out.” Only USD amounts are supported.
3. Optionally map a bank transaction ID, using a field that is unique and stable for each transaction. Leave it unmapped if the export only has reused check numbers, row numbers, or another non-unique reference. Categories can be imported or corrected during review.
4. Preview the rows. Mark card payments and transfers as Transfers, and incoming returned purchases as Refunds. Refunds reduce spending rather than increasing income. Imported transfers affect only the selected account; import the other account's side separately. Manual transfers still create both linked entries.
5. Resolve rows marked for review. Skip invalid/conflicting rows explicitly or correct the file. For similar existing transactions without a matching bank ID, choose Skip or explicitly import an additional purchase. The review table scrolls horizontally on smaller screens and paginates at 50 rows.
6. Confirm the review and save. The complete selection and batch record are saved atomically; an invalid or stale selection adds nothing. A summary reports added/skipped counts, and recent import history remains visible.

The exact same file cannot be processed twice for the same account, even after renaming. Stable bank IDs prevent overwriting existing transactions. Identical legitimate purchases within a file are preserved when no bank ID identifies them as the same transaction. Overlapping files without IDs require a review decision rather than automatic merging. Concurrent retries of the same file add transactions once.

Raw CSV contents are not stored. Normalized transactions, source identifiers/fingerprints, filename, column mapping, and batch counts are stored. Import batch records and their skip decisions remain immutable. Individual transactions can be corrected or removed/restored; original CSV source identifiers/fingerprints are retained, and repeating a file does not resurrect removed records. After a file has been processed, changing its column mapping does not reprocess it.

### Corrections, splits, removal, and export

Click a transaction name to change its description, date, amount, category/type, or notes. Expenses and refunds can be split into 2–20 categories; the split amounts must add up exactly to the parent amount. Income and transfers cannot be split. Account balances and income/spending use the parent transaction once; category charts use its component splits.

Edits to a manually linked transfer update both account entries atomically, preserving opposite amounts and the original direction. Removing either side removes both; restoring either side from the Removed transactions view restores both. A single imported transfer changes only its own account entry.

Changes carry revision numbers. If another member edits/removes/restores the same record first, a stale request is rejected rather than silently overwriting it. Close the editor, refresh, and reopen the transaction. Edits are recorded in database audit rows. Removal is recoverable and keeps import identities intact.

Use Export CSV for active transactions, including notes and split details. Text that could be interpreted as a spreadsheet formula is escaped. This is an inspectable export, not a full database backup or a complete split-preserving restore format.

### SimpleFIN connection setup

In Settings, select **Preview recent activity** on a connected account to see the latest 50 posted USD transactions across its supported accounts from the last 30 calendar days. The preview reports partial provider errors and keeps the ledger and dashboard totals unchanged. Provider behavior is tested with fixtures. A live preview requires network access and a real SimpleFIN setup token.

1. Run `npm run setup:env`. For an existing configuration this adds `BANK_DATA_ENCRYPTION_KEY` only if absent, preserving existing settings. The key is a private, stable 32-byte hexadecimal value; it is not a proxy credential. Include it in your protected recovery configuration. If it is lost, banks must be reconnected.
2. Restart/recreate the app so it receives the key. In Settings, follow the link to SimpleFIN Bridge to create a setup token. Bank sign-in happens at SimpleFIN, not in this app. Paste the setup token into the app's password field; never put it in chat or source control.
3. The server claims the token once and stores the resulting access URL using AES-256-GCM tied to the household and connection. It requests recent activity so the first import can be reviewed immediately. Access URLs, setup tokens, and ciphertext stay on the server.
4. Review the returned account names, USD balances, and provider balance dates. Checks are limited to once per hour; the provider may have additional subscription/refresh limitations. Unsupported currencies are identified without treating them as USD. Provider failures preserve the previous snapshot and show an attention status.
5. Disconnecting removes local credentials and the cached activity. Ledger data and link history are retained. Revoke the token in SimpleFIN Bridge as well to terminate provider access. If a one-time claim fails or is interrupted, disable that token and create a new one.

In Settings, open **Link account and import transactions** and select a SimpleFIN account and its existing USD ledger account. Choose the first UTC date whose activity your opening balance does not already include. The initial date must fall within the last 30 days, and saving the link fixes the account and date. The app uses complete provider responses to review up to 500 posted entries per account. Reviews use the encrypted connection snapshot for up to one hour. The next check replaces or removes expired data.

Review and classify each entry you want to save. A transfer or card payment records the selected account's side of the movement. A positive refund reduces spending. Entries that may already be in the ledger are held for reconciliation. A transaction already imported from SimpleFIN stays recognized after you edit or remove it. The app leaves existing opening balances and prior ledger entries intact. Use the provider balance as a separate reference when reconciling.

Only HTTPS endpoints on `bridge.simplefin.org` and `beta-bridge.simplefin.org` are accepted. Redirects are not followed. Requests preserve certificate verification, use timeouts and bounded responses, and send Basic authentication in the header rather than in the fetched URL.

The Codex environment's current restricted network policy blocks these provider hosts. Enable them through environment settings before attempting a live connection. In this managed workspace, use the proxy/CA override so runtime requests retain the platform's trust configuration:

```sh
docker compose -f compose.yaml -f compose.cloud.yaml --profile app up -d --build web
```

`compose.cloud.yaml` uses the current session's `CODEX_PROXY_CERT` as a read-only runtime mount and BuildKit secret; it never embeds the certificate or credentials in an image. Use the base Compose file for a normal production server without this managed proxy.

Protocol references: [stable SimpleFIN v1](https://github.com/simplefin/simplefin.github.com/blob/master/protocol-v1.md) and [current protocol draft](https://github.com/simplefin/simplefin.github.com/blob/master/protocol.md). The connector handles legacy `errors` and newer `errlist` messages as safe text. Live institution coverage, retention, and transaction sync remain future validation.

### Checks

```sh
npm run typecheck
npm run lint
npm test
npm run test:e2e
```

Browser tests build and start the production app on port 3100. They reset a **dedicated test database**, `household_e2e` by default, and never use the normal `household` database. The configured PostgreSQL user must be able to create that test database. To choose another test database, set `FINANCE_TEST_DATABASE_URL`; its name must end in `_e2e`, and its public schema will be reset. Do not point it at data you need to keep.

The tests exercise setup, public-signup rejection, sample data, mobile layout, account persistence, a card purchase/payment, household isolation, partner invitation/replay rejection, sign-out, local recovery, CSV preview/save, repeat files, concurrent imports, ambiguous matches, invalid-batch rollback, stale previews, oversized requests, refunds, transfer classification, split/note edits, optimistic concurrency, paired transfer removal/restoration, CSV export, and fixture-based bank credential/connection checks. Credentials are generated per run. Browser screenshots contain synthetic sample data and are written under `/tmp`.

If Chromium is installed at `/usr/bin/chromium`, tests use it. Otherwise install the Playwright browser with `npx playwright install chromium`, or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to an existing executable. CI installs the browser and required system libraries. CI is configured in `.github/workflows/ci.yml`; a local pass does not establish that hosted CI has run.

### Database changes

Edit `src/db/schema.ts`, then run:

```sh
npm run db:generate
npm run db:migrate
```

Review and commit generated SQL and migration metadata. The migration files here were regenerated from the recovered schema revisions for a fresh database. If you recover a database from the original cloud workspace, compare its migration journal and schema before using it with this checkout. Use migrations for deployment and plan data migrations and rollback when changing an existing schema.

## Cloud deployment and containers

The Dockerfile supports `linux/amd64` and `linux/arm64`. JavaScript is built on the builder's architecture, and production dependencies are installed for the target architecture. The runtime runs as the unprivileged `node` user and excludes `.env` files.

The deployment target is a persistent cloud server, with the provider still to be selected. The Codex workspace is a development/test environment; saving or publishing it does not provide permanent production hosting.

On a supported 64-bit Linux cloud host with Docker:

1. Run `npm run setup:env`, or create an equivalent private `.env` using `.env.example` as the field reference. Configure unique secrets.
2. Set `BETTER_AUTH_URL` to the exact HTTPS origin used to access the app, without a trailing slash. Apply the same origin for both users. When using Tailscale Serve, this is the host's HTTPS origin; keep access private.
3. Start the app and database:

```sh
docker compose --profile app up -d --build
docker compose ps
```

Compose binds the database and web ports to loopback by default. Configure private HTTPS access on the host and keep PostgreSQL private. Use persistent PostgreSQL storage with backups outside that server. The app runs migrations before starting, and Compose restarts the services after a reboot. Bank imports currently run from Settings.

For a cross-build from another CPU:

```sh
docker buildx build --platform linux/arm64 --load -t household-finance:arm64 .
```

In the managed cloud environment, networked Docker builds need the session's trusted proxy CA. Pass it using a BuildKit secret, preserving TLS verification:

```sh
docker buildx build --platform linux/arm64 \
  --secret id=proxy_ca,src="$CODEX_PROXY_CERT" \
  --load -t household-finance:arm64 .
```

The certificate is mounted only for dependency installation and is not copied into the image. An image build does not demonstrate a production deployment. Provider selection, persistent storage, HTTPS, restart behavior, and off-server backup/restore remain release work in Phase 6. ARM64 support is optional portability; a Raspberry Pi is no longer required.

Before an upgrade, make a database backup and preserve the private configuration needed to recover it. Rebuild/restart only after reviewing migration changes. A tested encrypted off-device backup is required before relying on this app as the sole copy of financial data; automated backup and restore tooling is not yet part of this increment.

## Account recovery

A person with administrative access to the app server and its database can reset a household member's password. The script uses Better Auth's password hashing and revokes existing sessions. It does not expose a public password-reset endpoint or require email delivery.

In a Bash terminal, read the new password without echoing or recording it in command history:

```sh
read -rs -p 'New password (at least 12 characters): ' finance_password
printf '\n'
printf '%s' "$finance_password" | npm run account:recover -- member@example.com
unset finance_password
```

For Compose, replace the `npm run` command in that pipeline with `docker compose exec -T web npm run account:recover -- member@example.com`.

## Next implementation work

Continue with matching reviewed entries to existing ledger records, safe relinking after reconnection, and reliable scheduled SimpleFIN syncing. Budgets, bills, richer reporting, and cloud deployment/recovery follow the [detailed roadmap](ROADMAP.md). `PROJECT.md` records product decisions and the scope of the current implementation.
