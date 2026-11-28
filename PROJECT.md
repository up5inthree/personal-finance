# Household finance app

See [ROADMAP.md](ROADMAP.md) for build phases, release scope, completion criteria, and the first implementation increment.

## Confirmed direction

- A private web app for a married couple, with separate sign-ins and a shared household view.
- A simple, clean, mobile-friendly interface.
- Budgets, recurring bills, consolidated transactions, debt tracking, and income/spending reports.
- AI assistance to identify savings opportunities, with a longer-term interest in automatic savings.
- US financial institutions.
- Primary bank-data provider: **SimpleFIN**, because the user found all of their banks in its institution list. Validate actual account and transaction coverage during integration.
- Hosting target: a private cloud deployment. The user switched away from the Raspberry Pi on November 9, 2026. The current Codex workspace is for development/testing; a production host is still to be selected.

## Feature references

- [Actual Budget](https://github.com/actualbudget/actual): envelope budgeting and transaction organization.
- [Securo](https://github.com/securo-finance/securo): account overview, recurring bills, debt, goals, reports, and bank-sync integrations.
- These are references for feature design. Direct code reuse requires following the source project's license.

## Integration boundaries

- Use SimpleFIN for read-only account, balance, and transaction syncing. Store access credentials on the server, outside source control and browser responses.
- Bank-feed access does not establish money-transfer capability. Automatic savings would need a separate supported transfer integration and explicit user authorization.
- Keep bank-provider logic separate from the household's account and transaction model.
- CSV import is implemented as a fallback, with review, duplicate protection, and transfer/refund classification. Pending/posted bank-feed reconciliation remains part of SimpleFIN work.
- Expose sync freshness and failures so financial summaries do not silently appear current.
- Stripe is not the selected bank-sync provider. No Stripe integration is required for the initial scope.

## Proposed additions and choices still open

- Crypto holdings tracking; custody and in-app crypto transactions are not decided.
- AI savings recommendations before any money-moving automation.
- Remaining deployment choices include the cloud provider, persistent storage/database, HTTPS/domain configuration, and the backup destination.
- Implemented stack: Next.js, TypeScript, PostgreSQL, Drizzle, and Better Auth, with Docker Compose packaging. The current interface uses custom CSS and accessible browser controls.
- Proposed production setup: a small cloud server running Docker Compose, HTTPS, and encrypted backups stored outside the server. Tailscale remains an optional private-access method.

## Current repository state

The first application increment is implemented under the working name **Together**. It includes controlled household setup, separate sign-ins, partner invitations, manual accounts and transactions, linked transfers, editable notes and category splits, recoverable removal/restoration, CSV export, reviewed CSV imports and batch history, dashboard summaries, a basic debt overview, and optional synthetic sample data. See [README.md](README.md) for startup, checks, and account recovery.

SimpleFIN token claiming, encrypted access storage, and read-only provider balance previews are implemented and fixture-tested. Transaction syncing and ledger mapping are still planned; the current environment needs provider network access before live validation.

Budget and bill pages explicitly identify features that are still planned. SimpleFIN transaction sync, detailed budget/debt planning, AI, and crypto are not connected or implemented yet. No live financial data has been loaded. Permanent cloud deployment and an off-server backup/restore test remain outstanding. Publishing the Codex environment saves a development snapshot; it does not deploy a permanent application.
