# Household Finance — Build Roadmap

Planning date: November 9, 2026. Status: the first working application increment is implemented; the full household release remains in progress.

This roadmap turns the direction in [PROJECT.md](PROJECT.md) into independently reviewable build milestones. Checked items have been implemented and verified at the scope stated; unchecked items describe work still to do. Each milestone needs its completion criteria demonstrated before it is considered finished.

Current increment: separate sign-ins, controlled setup/invitations, manual accounts and transactions, reviewed CSV imports and batch history, paired transfers, notes/splits and versioned corrections, recoverable removal, CSV export, encrypted SimpleFIN setup/account previews, overview/category summaries, basic debt balances, sample-data exploration, and account recovery. See [README.md](README.md) for operation and validation commands. Budgets and bills are labeled as upcoming, and live bank syncing and permanent cloud deployment remain ahead. Local validation passed: 87 unit tests, the complete production-browser household workflow including CSV review/save/retries, split/note corrections, competing edit rejection, paired removal/restoration, exports, and fixture-based connection failure/disconnect checks, type checking, linting, production builds, and repeated migrations. The current AMD64 production container separately passed fresh migrations, split edits, stale-edit rejection, removal/restoration, CSV export, and bank URL validation against a disposable database. SimpleFIN account previews and disconnect races are fixture-tested; live provider testing is blocked by current egress policy and lacks a user setup token. The earlier foundation was also cross-built for ARM64 and its native image-processing module was verified as AArch64. Hosted CI and permanent cloud deployment have not been run. ARM support is retained as optional portability; it is no longer a release requirement.

## 1. Product goal

Build a private, simple web app that helps two people understand and manage their household finances together. The home screen should answer:

1. What money do we have, and how current is that information?
2. What bills and debt payments are coming up?
3. How much of our budget is left to spend?
4. Are income, savings, and debt moving in the direction we want?

### Confirmed requirements

- Separate sign-ins for the user and their wife, with one shared household.
- US financial accounts and USD as the initial reporting currency.
- SimpleFIN as the primary bank-data source; the user found their banks in its institution list. Actual account coverage still needs validation.
- Consolidated transactions, category budgets, recurring bills, debt tracking, and income/spending reports.
- A clean interface that works on phones and larger screens.
- Private cloud hosting is the deployment target. The current Codex workspace supports development and testing; its publication flow is not an always-on application deployment.
- AI assistance to find ways to save money, with possible automatic savings in a later release.

### Proposed defaults for implementation

These are recommendations to use when implementation begins, not previously confirmed user selections. They can be adjusted without revisiting the product goals.

- Start with an envelope-style monthly budget, inspired by Actual: assign available money to categories, see what remains, and carry balances forward.
- Use a shared view of all connected household accounts. Labels such as yours, hers, and joint describe accounts; they do not create private access partitions.
- Launch with manual entries and CSV import as well as SimpleFIN, so a connection issue does not make the app unusable.
- Keep crypto tracking optional and outside the first release.
- Introduce AI recommendations before any feature that initiates transfers.

## 2. Release boundaries

| Milestone | Useful outcome | Included phases |
| --- | --- | --- |
| A — Working app foundation | Both people can sign in, enter or import transactions, and use the interface with sample or manual data. | 0–2 |
| B — Connected household finances | Real bank data feeds accounts, budgets, bills, debt views, and reports. | 3–5 |
| C — First household release | The app runs on a persistent cloud host with HTTPS, both users can access it, and an off-server backup has been restored successfully. | 6, plus release checks across 1–5 |
| D — Savings assistant | AI helps explain spending and identify savings, using verified calculations. | 7 |
| E — Optional extensions | Crypto tracking and, if separately selected, authorized savings transfers. | 8–9 |

The first household release includes both logins, SimpleFIN, CSV fallback, transactions, category budgets, recurring bills, debt, core reports, sync status, export, and backup/recovery. It does not depend on Stripe, crypto custody, investment trading, or AI.

## 3. Simple, clean interface

Use five main destinations. Put secondary tools behind contextual links or a small settings menu.

| Screen | Primary content and action |
| --- | --- |
| Home | Cash and budget summary, bills due soon, debt trend, and items needing attention. Open the relevant detail from each summary. |
| Transactions | One searchable list with account, date, payee, category, and amount. Support quick categorization and bulk edits. |
| Budget | Monthly category groups, amounts assigned, spending, and remaining balances. Make moving money between categories straightforward. |
| Bills | Upcoming list with due dates, expected amounts, recurrence, autopay labels, and payment status. Calendar view can follow later. |
| Debt | Total debt, balances, APRs, minimums, due dates, and payoff scenarios. |

Accounts and reports are reachable from Home; import, connections, household, backup status, and preferences belong in settings. Report content stays accessible without making every chart a navigation item.

Design requirements:

- [ ] Show a few important numbers first; use details on demand.
- [ ] Use restrained colors, readable type, consistent currency formatting, and generous spacing.
- [ ] Make forms, transaction rows, and navigation comfortable on a phone.
- [ ] Provide keyboard access, visible focus, accessible labels, adequate contrast, and information that does not rely on color alone.
- [ ] Design loading, empty, error, disconnected, and stale-data states alongside populated screens.
- [ ] Use clearly labeled synthetic data for development and previews.
- [ ] Keep internal implementation details out of household-facing screens.

Use Actual and Securo as feature references. Review their actual screens before settling the visual design; earlier research covered their READMEs, not a complete UI audit. Any direct source-code reuse needs a license review: Actual is MIT-licensed and Securo is AGPL-licensed.

## 4. Recommended technical shape

| Layer | Recommended default | Purpose |
| --- | --- | --- |
| Web app | Next.js, TypeScript, Tailwind CSS, accessible UI components | One responsive web application with server-side API handlers. |
| Database | PostgreSQL with Drizzle migrations | Durable relational data, household scoping, and transactional updates. |
| Authentication | A maintained self-hosted library, initially Better Auth subject to compatibility validation | Separate accounts and secure sessions without building password/session cryptography ourselves. |
| Validation | Shared schemas at server boundaries | Reject invalid amounts, dates, imports, and integration payloads. |
| Jobs | A small Node.js worker using PostgreSQL job state and locks | Bank sync, recurring calculations, retries, and later insights without a separate queue service. |
| Bank connection | Server-side SimpleFIN adapter | Keep provider payloads and credentials separate from the app's financial model. |
| Deployment | Docker Compose: web app, worker, PostgreSQL | Repeatable deployment to a supported persistent cloud host; AMD64 and ARM64 images are available. |
| Remote access | HTTPS on the selected cloud host; optionally restrict access with Tailscale | Secure access from both users' devices. |
| AI | Optional external model API behind a server-side adapter | Explanations and recommendations; financial calculations remain application code. |

Pin supported runtime and dependency versions during scaffolding and commit the lockfile. Use the same runtime family in development and containers. Keep this a single application with a worker; additional services should have a demonstrated need.

Logical flow: browser → authenticated app → household-scoped database. SimpleFIN → worker → normalization/reconciliation → database. The optional AI service receives only the data needed for an explicitly enabled feature.

## 5. Financial rules to settle before building summaries

- **Amounts:** store USD amounts as integer cents with an explicit currency. Avoid floating-point arithmetic for money. Reject unsupported currencies until conversion rules exist.
- **Dates:** distinguish posting date, authorization date where available, and sync time. Use one configurable household timezone for month boundaries and due dates; do not derive it from the server clock.
- **Income and spending:** transfers between household accounts are neither income nor expenses. Credit card purchases count as spending; paying the card must not count that spending again.
- **Cash forecasts:** a card payment is still a future cash outflow. Keep cash movement forecasts distinct from income/spending reports.
- **Credit card budgets:** define how funded purchases reserve money for a later card payment and how existing card debt is funded separately. Document worked examples before implementing envelope totals.
- **Imports:** stable provider IDs are the first deduplication key. Repeated same-amount purchases can be legitimate; amount/date/payee similarity alone must not silently merge them.
- **Balances:** opening balances and later balance snapshots are not income. Reconcile imported activity against provider balances without fabricating transactions to hide differences.
- **Pending activity:** define pending-to-posted matching, disappearing pending items, and how available balances already account for holds. Do not subtract a pending amount twice.
- **History:** show the available history start date. An incomplete month must not look like a complete spending or income report.
- **Edits:** preserve user categories, splits, notes, and exclusions when bank data refreshes. Keep source values available for reconciliation.
- **Debt:** do not count a linked credit card and its manually created debt record as two liabilities.
- **Auditability:** important totals should lead to the transactions or assumptions that produced them.

## 6. Build phases

### Phase 0 — Confirm the implementation contract

Dependencies: none. Most work uses public documentation and synthetic examples; live bank credentials are not needed yet.

- [ ] Record the selected stack, monthly budget behavior, household sharing rules, and timezone defaults.
- [ ] Select a supported cloud host, persistent database/storage, HTTPS access, expected costs, and a backup destination before production deployment.
- [ ] Check current SimpleFIN documentation for token claiming, authentication, account/history availability, refresh limits, errors, and connection recovery.
- [ ] Review Actual and Securo screens and sketch Home, Transactions, and Budget using synthetic data.
- [ ] Write worked examples for transfers, card purchases/payments, existing card debt, refunds, budget rollover, and opening balances.
- [ ] Define the minimal schema: users, sessions, household/memberships, accounts, connections, balance snapshots, transactions/splits, categories, monthly allocations, bills/occurrences, debt terms, sync runs, and jobs.
- [ ] Record unresolved provider behavior as questions to test, rather than treating assumptions as confirmed capabilities.

**Complete when:** the implementation has a clear data contract, the main accounting examples have expected results, and the selected architecture has a credible persistent cloud deployment path. Provider selection and credentials do not block local development.

### Phase 1 — App foundation and separate sign-ins

Dependencies: Phase 0 decisions relevant to schema, authentication, and design.

- [x] Scaffold the application, database migrations, local container configuration, and synthetic development data.
- [x] Establish the five-destination responsive shell and shared loading/error/form patterns.
- [x] Implement controlled first-user setup and an expiring invitation for the second user. Keep public registration disabled.
- [x] Implement sign-in/out and server-side session checks using the authentication library.
- [x] Scope every financial query and mutation to authenticated household membership.
- [x] Define a documented local account-recovery path that does not require an email delivery service for the first release.
- [x] Add health/readiness checks that verify database access without revealing configuration or financial data.
- [x] Set up CI for type checking, relevant linting, migrations, a production build, and meaningful tests as features arrive.
- [x] Build an ARM-compatible container early; confirm dependency compatibility before adding more integrations.

**Complete when:** both users can access the same household; signed-out and unrelated users cannot access its records; the production app starts against a fresh migrated database. Browser checks exercise sign-in, navigation, and a representative protected action.

### Phase 2 — Accounts, transactions, and CSV import

Dependencies: Phase 1. This is the first complete vertical slice using local data.

- [x] Create manual checking, savings, cash, credit card, and loan accounts with opening balances and ownership labels.
- [x] Add manual transactions, categories, splits, notes, and linked manual transfers.
- [ ] Build transaction search, filters, sorting, pagination, bulk categorization, and uncategorized review.
- [x] Implement CSV column mapping, a preview, validation errors, explicit date/amount conventions, and an import summary.
- [x] Track import batches and source identifiers; make retrying the same import safe while preserving legitimate repeated purchases.
- [x] Provide transaction CSV export with notes and split details.
- [ ] Provide a reconciliation view for account balances and link imported transfer counterparts.
- [x] Persist corrections transactionally, reject competing stale revisions, audit edits, and support recoverable removal/restoration.

**Complete when:** a sample month can be imported twice without duplicates; income/spending totals exclude transfers and card payments; splits and refunds produce the expected totals; both users see persisted changes after reload. Invalid rows do not create an unexplained partial import.

### Phase 3 — SimpleFIN connection and reliable syncing

Dependencies: the account/transaction model from Phase 2. Provider research and adapter fixtures can begin earlier.

- [x] Add server-side setup-token claiming, encrypted access storage, and read-only provider account previews.
- [x] Preview recent posted USD activity, with explicit date coverage and provider errors, before linking accounts or importing data.
- [x] Link a provider account to an existing USD ledger account with an explicit start date and review posted transactions before saving.
- [x] Skip previously imported provider IDs and hold possible duplicates against manual and CSV records. Preserve existing opening balances, transaction edits, and removals.
- [ ] Reconcile possible matches against existing ledger records, verify balances against the provider, and support safe relinking after reconnection.
- [x] Treat setup tokens and access URLs as credentials: exclude them from logs, exports, browser responses, and source control. Use an appropriate server-only credential store with a recovery plan.
- [x] Enforce documented Bridge HTTPS hosts, reject redirects, and bound/timestamp provider requests. Environment egress changes still need user review before live validation.
- [ ] Store provider IDs, raw source fields needed for reconciliation, history coverage, last success, and per-account freshness.
- [ ] Add scheduled and manual sync through the same job path, respecting documented provider limits.
- [ ] Use connection-level locking, bounded retries, timeouts, and persistent job state so overlapping jobs and restarts are safe.
- [ ] Implement idempotent inserts/updates, pending-to-posted handling based on observed provider behavior, and safe reconnection/account mapping.
- [ ] Preserve user edits across refreshes and expose items needing reconciliation.
- [x] Show safe provider errors and account snapshot dates; preserve prior previews on failures and keep disconnected connections disconnected after late responses.
- [ ] Apply the same freshness/error behavior to imported ledger transactions during syncing.
- [ ] Validate actual account coverage against the user's selected institutions when a live connection is available.

**Complete when:** fixture-based tests cover repeated syncs, partial failures, changed transactions, and restart recovery. Live network/credential validation remains outstanding. Before calling live bank syncing complete, demonstrate a live sync and a repeated sync with no duplicate activity, with balances and sample transactions checked against the source institutions. The user supplies access through a secure configuration or app flow, never chat.

### Phase 4 — Budgets, recurring bills, and debt

Dependencies: Phase 2. Build in parallel with provider work through ordinary implementation sequencing; do not require a live feed to test these features.

- [ ] Implement category groups, monthly allocations, remaining amounts, rollover, moving money between categories, and overspending indicators.
- [ ] Implement the agreed credit card payment reserve and existing-debt treatment using the Phase 0 examples.
- [ ] Add manual recurring bills with monthly/weekly/annual schedules, due-date handling, expected amounts, autopay labels, and upcoming occurrences.
- [ ] Suggest recurring bills from transaction patterns, but require confirmation before creating or changing a schedule.
- [ ] Match payments to bill occurrences with a review path so a forecast obligation is not retained after it is paid.
- [ ] Add debt balances, APRs, minimums, due dates, and optional promotional-rate end dates; allow manual terms when feeds do not supply them.
- [ ] Compare highest-interest-first and smallest-balance-first payoff plans using explicit assumptions about rates, extra payments, and new charges.
- [ ] Add savings goals and earmarked funds, including irregular expenses such as annual insurance.

**Complete when:** a full month can be budgeted; rollover and card payments match the worked examples; annual and month-end bills appear on the correct dates; linked debts are counted once; payoff estimates visibly state assumptions and are labeled estimates.

### Phase 5 — Dashboard, reports, and spending forecast

Dependencies: normalized transactions from Phase 2 and the budget/obligation rules from Phase 4. Reuse the same calculations across screens.

- [ ] Build Home with account freshness, budget remaining, bills due soon, total debt, goal progress, and uncategorized activity needing attention.
- [ ] Add income-versus-expenses, category spending, cash movement, debt trend, and net-worth reports with date and account filters.
- [ ] Explain report definitions and support drill-down to source records. Keep cash movement distinct from income and spending.
- [ ] Mark incomplete historical periods and distinguish debt/assets with manual or stale valuations.
- [ ] Implement a deterministic cash forecast for a selected horizon, with expected income, bills, debt payments, protected savings, and a configurable cash cushion.
- [ ] Define overlap rules so a budget reserve, a bill, and a pending transaction representing the same obligation are not deducted repeatedly.
- [ ] Show forecast inputs, excluded accounts, assumptions, and freshness. Label an eventual “safe to spend” figure as an estimate, and withhold it when required inputs are missing or too stale.
- [ ] Check chart readability and table alternatives on phones and for keyboard users.

**Complete when:** reports reconcile to the same sample ledger; totals remain consistent under filters and month boundaries; forecast examples cover irregular income, card payments, stale feeds, and insufficient cash. No AI model is needed to calculate these numbers.

### Phase 6 — Permanent cloud deployment and household release

Dependencies: Phases 1–5 for the complete release. Container and backup work should start earlier.

- [ ] Select an always-on production host and verify its supported OS/architecture, persistent storage, database access, expected costs, and deployment credentials. The Codex development environment is not the production host.
- [ ] Deploy web, worker, and PostgreSQL using Docker Compose with persistent storage and restart policies, or document the selected managed equivalents.
- [ ] Bind services appropriately for private access; keep PostgreSQL off public interfaces. Set up HTTPS and authenticated access from both users' devices, using the selected remote-access method.
- [ ] Document first setup, migrations, upgrade, rollback constraints, secret rotation, and recovery without embedding credentials.
- [ ] Configure automated encrypted database backups stored outside the application server, with retention and visible failure status. Include the configuration/key recovery material needed to make a restore usable.
- [ ] Restore a current backup into an isolated database and verify sign-in, household data, record counts, and representative report totals.
- [ ] Verify reboot recovery, persistent financial data, worker restart behavior, sync scheduling, and graceful handling of network loss.
- [ ] Exercise representative multi-year transaction volumes and record page-load, sync, memory, and disk behavior on the selected cloud host. Investigate unacceptable latency or memory pressure before release.
- [ ] Complete a household walkthrough on two separate accounts and phones. Resolve blocking usability and correctness issues.

**Complete when:** the production cloud deployment serves both users, the worker resumes after restart, live syncing has been validated, and a tested off-server backup can recover usable data. If production host access or credentials are unavailable, report those checks as outstanding rather than calling the release ready.

### Phase 7 — AI savings assistant

Build on the reporting and forecast calculations. Start with spending explanations, proposed categories, and savings suggestions, with a way to review the figures behind each suggestion.

### Optional extensions

Track existing crypto balances as a separate read-only integration. Any savings transfers require a supported integration and separate authorization.

## Environment configuration checkpoint

The saved environment draft now contains tested dependency-installation/startup instructions and custom access for `bridge.simplefin.org` and `beta-bridge.simplefin.org`, preserving package-manager presets. Saving this draft did not apply or publish it: the running instance still reports no custom allowed hosts. Review/save the changes in environment settings, then publish the updated environment when ready. This remains separate from permanent production hosting.
