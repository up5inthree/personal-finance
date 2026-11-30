import { test, expect } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { db, pool } from "../../src/db";
import {
  bankAccounts,
  households,
  transactions,
  transactionEdits,
  bankConnections,
} from "../../src/db/schema";
import { eq } from "drizzle-orm";
import {
  connectSimplefin,
  checkBankConnection,
} from "../../src/lib/bank-connections";
import type { SimplefinTransport } from "../../src/lib/simplefin";
import { householdDate } from "../../src/lib/finance";
import type { CsvChoice, CsvInput, CsvPreview } from "../../src/lib/csv";

test.afterAll(async () => {
  await pool.end();
});
test("two members share persistent finances with private access and correct transfer totals", async ({
  page,
  browser,
  request,
}) => {
  const password = randomBytes(20).toString("hex");
  const email = `alex-${randomUUID()}@example.test`;
  const partnerEmail = `sam-${randomUUID()}@example.test`;
  const errors: string[] = [];
  let foreignAccountId = "";
  page.on("pageerror", (e) => errors.push(e.message));
  await test.step("protect the app and disable public registration", async () => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    expect(
      (
        await request.post("/api/accounts", {
          headers: { origin: "http://localhost:3100" },
          data: {},
        })
      ).status(),
    ).toBe(401);
    expect(
      (
        await request.post("/api/auth/sign-up/email", {
          data: { email, password, name: "Alex" },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await request.post("/api/setup", {
          headers: { origin: "https://unrelated.example" },
          data: {},
        })
      ).status(),
    ).toBe(403);
  });
  await test.step("bootstrap a private household", async () => {
    await page.goto("/setup");
    await page.getByLabel("Your name", { exact: true }).fill("Alex Taylor");
    await page
      .getByLabel("Household name", { exact: true })
      .fill("Our household");
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page
      .getByLabel("Private setup token", { exact: true })
      .fill(process.env.BOOTSTRAP_TOKEN!);
    await page
      .getByRole("button", { name: "Create household", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "Looking good, Alex." }),
    ).toBeVisible();
  });
  await test.step("explore explicitly labeled sample data on desktop and mobile", async () => {
    await page
      .getByRole("button", { name: "Explore with sample data" })
      .click();
    await expect(page.getByText("Sample data", { exact: true })).toBeVisible();
    await expect(
      page.getByText("Home essentials", { exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: "/tmp/household-overview-desktop.png",
      fullPage: true,
      animations: "disabled",
    });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: "/tmp/household-overview-mobile.png",
      fullPage: true,
      animations: "disabled",
    });
    await page.getByRole("button", { name: "Toggle navigation" }).click();
    await page.getByRole("link", { name: "Accounts", exact: true }).click();
    await page.setViewportSize({ width: 1440, height: 1050 });
    await page
      .getByRole("button", { name: "Clear sample accounts", exact: true })
      .click();
    await page.getByRole("button", { name: "Clear and start fresh" }).click();
    await expect(page.getByText("A home for every account.")).toBeVisible();
  });
  await test.step("create cash and credit accounts with real persistence", async () => {
    for (const account of [
      { name: "Household checking", type: "checking", balance: "1000.00" },
      { name: "Household card", type: "credit", balance: "200.00" },
    ]) {
      await page
        .getByRole("button", { name: "Add account", exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: "Add an account" });
      await dialog
        .getByLabel("Account name", { exact: true })
        .fill(account.name);
      await dialog
        .getByLabel("Account type", { exact: true })
        .selectOption(account.type);
      await dialog
        .getByLabel("Opening balance (USD)", { exact: true })
        .fill(account.balance);
      await dialog.getByRole("button", { name: "Save account" }).click();
      await expect(
        page.getByRole("heading", { name: account.name, exact: true }),
      ).toBeVisible();
    }
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Household checking", exact: true }),
    ).toBeVisible();
  });
  await test.step("record a card purchase and a linked payment without double counting", async () => {
    await page.getByRole("link", { name: "Transactions", exact: true }).click();
    for (const transfer of [false, true]) {
      await page
        .getByRole("button", { name: "Add transaction", exact: true })
        .click();
      const dialog = page.getByRole("dialog", { name: "Add a transaction" });
      if (transfer) {
        await dialog
          .getByLabel("Transaction type", { exact: true })
          .selectOption("transfer");
        await dialog
          .getByLabel("From account", { exact: true })
          .selectOption({ label: "Household checking" });
        await dialog
          .getByLabel("To account", { exact: true })
          .selectOption({ label: "Household card" });
        await dialog
          .getByLabel("Description", { exact: true })
          .fill("Card payment");
      } else {
        await dialog
          .getByLabel("Account", { exact: true })
          .selectOption({ label: "Household card" });
        await dialog
          .getByLabel("Payee or description", { exact: true })
          .fill("Weekly groceries");
      }
      await dialog.getByLabel("Amount (USD)", { exact: true }).fill("50.00");
      await dialog.getByRole("button", { name: "Save transaction" }).click();
      await expect(dialog).not.toBeVisible();
    }
    await expect(
      page.getByText("Weekly groceries", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("Card payment", { exact: true })).toHaveCount(
      2,
    );
    await page.getByRole("link", { name: "Overview", exact: true }).click();
    await expect(
      page
        .locator(".metric-card")
        .filter({ hasText: "Cash available" })
        .getByText("$950.00", { exact: true }),
    ).toBeVisible();
    await expect(
      page
        .locator(".metric-card")
        .filter({ hasText: "Spent this month" })
        .getByText("$50.00", { exact: true }),
    ).toBeVisible();
    await expect(
      page
        .locator(".metric-card")
        .filter({ hasText: "Total debt" })
        .getByText("$200.00", { exact: true }),
    ).toBeVisible();
    await expect(
      page
        .locator(".metric-card")
        .filter({ hasText: "Income this month" })
        .getByText("$0.00", { exact: true }),
    ).toBeVisible();
  });
  await test.step("reject account access outside the signed-in household", async () => {
    const householdId = randomUUID(),
      foreignId = randomUUID();
    foreignAccountId = foreignId;
    await db
      .insert(households)
      .values({ id: householdId, name: "Unrelated household" });
    await db.insert(bankAccounts).values({
      id: foreignId,
      householdId,
      name: "Private foreign account",
      type: "checking",
      institution: "Test",
      openingBalanceCents: 0,
    });
    const response = await page.request.post("/api/transactions", {
      headers: { origin: "http://localhost:3100" },
      data: {
        accountId: foreignId,
        kind: "expense",
        payee: "Unauthorized attempt",
        amount: "10.00",
        category: "Other",
        date: "2026-01-01",
      },
    });
    expect(response.status()).toBe(404);
    await page.goto("/accounts");
    await expect(page.getByText("Private foreign account")).toHaveCount(0);
  });
  await test.step("invite the partner, share balances, and prevent invitation replay", async () => {
    await page.getByRole("link", { name: "Settings", exact: true }).click();
    await page
      .getByLabel("Partner’s email address", { exact: true })
      .fill(partnerEmail);
    await page
      .getByRole("button", { name: "Create invitation", exact: true })
      .click();
    const invitation = page.getByLabel("Private invitation link", {
      exact: true,
    });
    await expect(invitation).toBeVisible();
    const url = await invitation.inputValue();
    const context = await browser.newContext();
    const partner = await context.newPage();
    await partner.goto(url);
    await partner.getByLabel("Your name", { exact: true }).fill("Sam Taylor");
    await partner
      .getByLabel("Email address", { exact: true })
      .fill(partnerEmail);
    await partner.getByLabel("Password", { exact: true }).fill(password);
    await partner
      .getByRole("button", { name: "Join household", exact: true })
      .click();
    await expect(
      partner.getByRole("heading", { name: "Looking good, Sam." }),
    ).toBeVisible();
    await expect(
      partner
        .locator(".metric-card")
        .filter({ hasText: "Cash available" })
        .getByText("$950.00", { exact: true }),
    ).toBeVisible();
    const replay = await request.post("/api/join", {
      headers: { origin: "http://localhost:3100" },
      data: {
        token: url.split("#")[1],
        email: partnerEmail,
        name: "Sam",
        password,
      },
    });
    expect(replay.status()).toBe(400);
    const memberInvite = await partner.request.post("/api/invitations", {
      headers: { origin: "http://localhost:3100" },
      data: { email: "third@example.test" },
    });
    expect(memberInvite.status()).toBe(403);
    await partner
      .getByRole("button", { name: "Sign out", exact: true })
      .click();
    await expect(partner).toHaveURL(/\/login$/);
    await partner.goto("/");
    await expect(partner).toHaveURL(/\/login$/);
    await context.close();
  });
  await test.step("preview and import CSV with transfers, refunds, and a repeat file", async () => {
    await page.goto("/transactions");
    await page.getByRole("link", { name: "Import CSV", exact: true }).click();
    await page
      .getByLabel("Import into account", { exact: true })
      .selectOption({ label: "Household checking" });
    const date = householdDate("America/New_York").slice(0, 7) + "-01";
    const csv = `Date,Description,Amount,ID,Category\n${date},CSV groceries,-25.00,csv-groc-1,Groceries\n${date},CSV card payment,-40.00,csv-pay-1,Other\n${date},CSV returned groceries,10.00,csv-refund-1,Groceries`;
    await page.getByLabel("CSV file", { exact: true }).setInputFiles({
      name: "checking.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    await page
      .getByRole("button", { name: "Preview import", exact: true })
      .click();
    await expect(
      page.getByText("Nothing saved yet", { exact: true }),
    ).toBeVisible();
    await page
      .getByLabel("Type for row 2", { exact: true })
      .selectOption("transfer");
    await page
      .getByLabel("Type for row 3", { exact: true })
      .selectOption("refund");
    await expect(
      page.getByLabel("Category for row 2", { exact: true }),
    ).toHaveValue("Transfer");
    await expect(
      page.getByLabel("Category for row 3", { exact: true }),
    ).toHaveValue("Groceries");
    await page.screenshot({
      path: "/tmp/household-csv-review-desktop.png",
      fullPage: true,
      animations: "disabled",
    });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: "/tmp/household-csv-review-mobile.png",
      fullPage: true,
      animations: "disabled",
    });
    await page.setViewportSize({ width: 1440, height: 1050 });
    await page
      .getByRole("checkbox", {
        name: "I checked transfers, refunds, and the starting balance for this account.",
      })
      .check();
    await page
      .getByRole("button", {
        name: "Save reviewed import (3 new)",
        exact: true,
      })
      .click();
    await expect(page.getByRole("status")).toContainText("3 added · 0 skipped");
    await page
      .getByRole("button", { name: "Import another file", exact: true })
      .click();
    await page.getByLabel("CSV file", { exact: true }).setInputFiles({
      name: "renamed-checking.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    await page
      .getByRole("button", { name: "Preview import", exact: true })
      .click();
    await expect(
      page.getByText(/This exact file was already processed for this account/),
    ).toBeVisible();
    await page.goto("/");
    await expect(
      page
        .locator(".metric-card")
        .filter({ hasText: "Cash available" })
        .getByText("$895.00", { exact: true }),
    ).toBeVisible();
    await expect(
      page
        .locator(".metric-card")
        .filter({ hasText: "Spent this month" })
        .getByText("$65.00", { exact: true }),
    ).toBeVisible();
    await expect(
      page
        .locator(".metric-card")
        .filter({ hasText: "Income this month" })
        .getByText("$0.00", { exact: true }),
    ).toBeVisible();
  });
  await test.step("keep CSV retries atomic and protect account scope", async () => {
    const origin = { origin: "http://localhost:3100" };
    await page.goto("/transactions/import");
    const accountId = await page
      .getByLabel("Import into account", { exact: true })
      .inputValue();
    const date = householdDate("America/New_York").slice(0, 7) + "-01";
    const input: CsvInput = {
      accountId,
      filename: "repeated-purchases.csv",
      csv: `Date,Description,Amount\n${date},Repeated cafe,-5.00\n${date},Repeated cafe,-5.00`,
      mapping: {
        date: 0,
        payee: 1,
        dateFormat: "iso",
        amountMode: "signed",
        amount: 2,
        debit: null,
        credit: null,
        sourceId: null,
        category: null,
        positiveMeans: "in",
      },
    };
    const previewFor = async (data: CsvInput): Promise<CsvPreview> => {
      const r = await page.request.post("/api/imports/preview", {
        headers: origin,
        data,
      });
      expect(r.status()).toBe(200);
      return r.json();
    };
    const payload = (
      data: CsvInput,
      preview: CsvPreview,
      action: CsvChoice["action"] = "import",
    ) => ({
      ...data,
      digest: preview.digest,
      reviewed: true,
      choices: preview.rows.map((row) => ({
        row: row.row,
        action,
        kind: row.kind,
        category: row.category,
      })),
    });
    const preview = await previewFor(input);
    expect(preview.rows.map((r) => r.status)).toEqual(["ready", "ready"]);
    const saved = await Promise.all(
      [1, 2].map(() =>
        page.request.post("/api/imports/commit", {
          headers: origin,
          data: payload(input, preview),
        }),
      ),
    );
    expect(saved.map((r) => r.status())).toEqual([200, 200]);
    const counts = await Promise.all(saved.map((r) => r.json()));
    expect(counts.map((r) => r.inserted).sort()).toEqual([0, 2]);
    const overlap = {
      ...input,
      filename: "overlap.csv",
      csv: input.csv + "\n",
    };
    const similar = await previewFor(overlap);
    expect(similar.rows.map((r) => r.status)).toEqual(["match", "match"]);
    const skip = await page.request.post("/api/imports/commit", {
      headers: origin,
      data: payload(overlap, similar, "skip"),
    });
    expect(skip.status()).toBe(200);
    expect((await skip.json()).inserted).toBe(0);
    const invalid = {
      ...input,
      filename: "invalid.csv",
      csv: `Date,Description,Amount\n${date},Should not save,-8.00\n2026-02-30,Invalid amount,nope`,
    };
    const invalidPreview = await previewFor(invalid);
    expect(invalidPreview.rows[1].status).toBe("invalid");
    const rejected = await page.request.post("/api/imports/commit", {
      headers: origin,
      data: payload(invalid, invalidPreview),
    });
    expect(rejected.status()).toBe(400);
    const staleInput = {
      ...input,
      filename: "stale.csv",
      csv: `Date,Description,Amount\n${date},Stale import match,-7.00`,
    };
    const stale = await previewFor(staleInput);
    expect(
      (
        await page.request.post("/api/transactions", {
          headers: origin,
          data: {
            accountId,
            date,
            payee: "Stale import match",
            amount: "7.00",
            category: "Other",
            kind: "expense",
          },
        })
      ).status(),
    ).toBe(200);
    expect(
      (
        await page.request.post("/api/imports/commit", {
          headers: origin,
          data: payload(staleInput, stale),
        })
      ).status(),
    ).toBe(409);
    expect(
      (
        await page.request.post("/api/imports/preview", {
          headers: origin,
          data: { ...input, accountId: foreignAccountId },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await page.request.post("/api/imports/preview", {
          headers: origin,
          data: { ...input, csv: "x".repeat(4 * 1024 * 1024 + 100) },
        })
      ).status(),
    ).toBe(413);
    await page.goto("/transactions");
    await expect(page.getByText("Repeated cafe", { exact: true })).toHaveCount(
      2,
    );
    await expect(
      page.getByText("Should not save", { exact: true }),
    ).toHaveCount(0);
  });
  await test.step("edit splits and notes, reject stale edits, and restore a complete transfer", async () => {
    await page.goto("/transactions");
    await page
      .getByRole("button", { name: "Edit Weekly groceries", exact: true })
      .click();
    const dialog = page.getByRole("dialog", {
      name: "Edit transaction",
      exact: true,
    });
    await dialog
      .getByLabel("Description", { exact: true })
      .fill("Weekly groceries corrected");
    await dialog
      .getByRole("button", { name: "Add split", exact: true })
      .click();
    await dialog
      .getByLabel("Split category 1", { exact: true })
      .fill("Groceries");
    await dialog.getByLabel("Split amount 1", { exact: true }).fill("30.00");
    await dialog.getByLabel("Split category 2", { exact: true }).fill("Home");
    await dialog.getByLabel("Split amount 2", { exact: true }).fill("15.00");
    await dialog
      .getByLabel("Notes", { exact: true })
      .fill("Shared household purchase");
    await dialog
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await expect(dialog.getByRole("alert")).toContainText("add up exactly");
    await dialog.getByLabel("Split amount 2", { exact: true }).fill("20.00");
    await page.screenshot({
      path: "/tmp/household-transaction-editor.png",
      fullPage: true,
      animations: "disabled",
    });
    await dialog
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await expect(dialog).not.toBeVisible();
    await page.reload();
    await expect(
      page.getByText("Shared household purchase", { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText("Groceries $30.00 · Home $20.00", { exact: true }),
    ).toBeVisible();
    const [edited] = await db
      .select()
      .from(transactions)
      .where(eq(transactions.payee, "Weekly groceries corrected"));
    const update = {
      revision: edited.revision,
      payee: edited.payee,
      date: edited.date,
      amount: "50.00",
      kind: "expense",
      category: "Split",
      notes: "First correction",
      splits: [
        { category: "Groceries", amount: "30.00" },
        { category: "Home", amount: "20.00" },
      ],
    };
    const raced = await Promise.all(
      ["First correction", "Second correction"].map((notes) =>
        page.request.patch(`/api/transactions/${edited.id}`, {
          headers: { origin: "http://localhost:3100" },
          data: { ...update, notes },
        }),
      ),
    );
    expect(raced.map((r) => r.status()).sort()).toEqual([200, 409]);
    const edits = await db
      .select()
      .from(transactionEdits)
      .where(eq(transactionEdits.transactionId, edited.id));
    expect(edits).toHaveLength(2);
    const [foreignAccount] = await db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.id, foreignAccountId));
    const foreignTransactionId = randomUUID();
    await db.insert(transactions).values({
      id: foreignTransactionId,
      householdId: foreignAccount.householdId,
      accountId: foreignAccountId,
      payee: "Foreign private transaction",
      category: "Other",
      kind: "expense",
      amountCents: -100,
      date: edited.date,
      createdBy: edited.createdBy,
    });
    expect(
      (
        await page.request.patch(`/api/transactions/${foreignTransactionId}`, {
          headers: { origin: "http://localhost:3100" },
          data: { ...update, revision: 0 },
        })
      ).status(),
    ).toBe(404);
    await page.reload();
    await page
      .getByRole("button", { name: "Edit Card payment", exact: true })
      .first()
      .click();
    await dialog.getByLabel("Amount (USD)", { exact: true }).fill("60.00");
    await dialog
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await expect(dialog).not.toBeVisible();
    const pair = await db
      .select()
      .from(transactions)
      .where(eq(transactions.payee, "Card payment"));
    expect(pair).toHaveLength(2);
    expect(pair.reduce((sum, r) => sum + r.amountCents, 0)).toBe(0);
    expect(pair.every((r) => Math.abs(r.amountCents) === 6000)).toBe(true);
    await page
      .getByRole("button", { name: "Edit Card payment", exact: true })
      .first()
      .click();
    await dialog.getByRole("button", { name: "Remove", exact: true }).click();
    await dialog
      .getByRole("button", { name: "Confirm removal", exact: true })
      .click();
    await expect(dialog).not.toBeVisible();
    await expect(page.getByText("Card payment", { exact: true })).toHaveCount(
      0,
    );
    await page.reload();
    await page
      .getByLabel("Transaction status", { exact: true })
      .selectOption("removed");
    await expect(page.getByText("Card payment", { exact: true })).toHaveCount(
      2,
    );
    await page
      .getByRole("button", { name: "Restore", exact: true })
      .first()
      .click();
    await expect(page.getByText("Card payment", { exact: true })).toHaveCount(
      0,
    );
    await page
      .getByLabel("Transaction status", { exact: true })
      .selectOption("active");
    await expect(page.getByText("Card payment", { exact: true })).toHaveCount(
      2,
    );
    const exported = await page.request.get("/api/transactions/export");
    expect(exported.status()).toBe(200);
    expect(exported.headers()["content-type"]).toContain("text/csv");
    const text = await exported.text();
    expect(text).toContain("Weekly groceries corrected");
    expect(text).toContain("Split details");
    expect(text.includes("Foreign private transaction")).toBe(false);
    expect((await request.get("/api/transactions/export")).status()).toBe(401);
  });
  await test.step("save an encrypted fixture connection, preserve snapshots on failure, and disconnect safely", async () => {
    await page.goto("/");
    const beforeCash = await page
      .locator(".metric-card")
      .filter({ hasText: "Cash available" })
      .locator(".metric-value")
      .textContent();
    const [ownerTransaction] = await db
      .select()
      .from(transactions)
      .where(eq(transactions.payee, "Weekly groceries corrected"));
    const claim = `https://bridge.simplefin.org/simplefin/claim/fixture-${randomUUID()}`;
    const token = Buffer.from(claim).toString("base64");
    const access =
      "https://fixture-user:fixture-pass@bridge.simplefin.org/simplefin";
    const payload = {
      errors: [],
      accounts: [
        {
          id: "fixture-checking",
          name: "Provider checking",
          org: { name: "Fixture institution", domain: "example.test" },
          currency: "USD",
          balance: "325.00",
          "balance-date": Math.floor(Date.now() / 1000),
        },
      ],
    };
    let calls = 0;
    const transport: SimplefinTransport = async (_url, init) => {
      calls++;
      return init?.method === "POST"
        ? new Response(access)
        : Response.json(payload);
    };
    const context = {
      householdId: ownerTransaction.householdId,
      userId: ownerTransaction.createdBy,
    };
    const connected = await connectSimplefin(context, "Fixture banks", token, {
      transport,
    });
    expect(connected.accounts[0].balanceCents).toBe(32500);
    expect(JSON.stringify(connected).includes("fixture-pass")).toBe(false);
    expect(
      JSON.stringify(connected).includes(process.env.BANK_DATA_ENCRYPTION_KEY!),
    ).toBe(false);
    const [stored] = await db
      .select()
      .from(bankConnections)
      .where(eq(bankConnections.id, connected.id));
    expect(stored.encryptedAccessUrl?.startsWith("v1:")).toBe(true);
    expect(stored.encryptedAccessUrl?.includes("fixture-pass")).toBe(false);
    await connectSimplefin(context, "Same token", token, { transport });
    expect(calls).toBe(2);
    await page.goto("/settings");
    await expect(
      page.getByText("Provider checking", { exact: true }),
    ).toBeVisible();
    await expect(page.getByText("$325.00", { exact: true })).toBeVisible();
    const previewButton = page.getByRole("button", {
      name: "Preview recent activity",
      exact: true,
    });
    await expect(previewButton).toBeVisible();
    expect(
      (
        await page.request.post(`/api/bank-connections/${connected.id}/check`, {
          headers: { origin: "http://localhost:3100" },
          data: {},
        })
      ).status(),
    ).toBe(429);
    expect(
      (
        await page.request.post("/api/bank-connections", {
          headers: { origin: "http://localhost:3100" },
          data: {
            label: "Blocked token",
            token: Buffer.from("http://127.0.0.1/private").toString("base64"),
          },
        })
      ).status(),
    ).toBe(400);
    await db
      .update(bankConnections)
      .set({ lastAttemptAt: new Date(Date.now() - 2 * 60 * 60_000) })
      .where(eq(bankConnections.id, connected.id));
    await page.route(
      `**/api/bank-connections/${connected.id}/check?activity=1`,
      async (route) => {
        const preview = await checkBankConnection(
          connected.id,
          context.householdId,
          {
            includeActivity: true,
            transport: async () =>
              Response.json({
                ...payload,
                accounts: [
                  {
                    ...payload.accounts[0],
                    transactions: [
                      {
                        id: "private-provider-activity-id",
                        posted: Math.floor(Date.now() / 1000),
                        amount: "-19.50",
                        description: "Preview-only bookstore",
                      },
                    ],
                  },
                ],
              }),
          },
        );
        expect(JSON.stringify(preview)).not.toContain(
          "private-provider-activity-id",
        );
        await route.fulfill({ json: preview });
      },
      { times: 1 },
    );
    await previewButton.click();
    const previewTable = page.getByRole("table", {
      name: "Posted transactions from SimpleFIN",
    });
    await expect(
      previewTable.getByText("Preview-only bookstore", { exact: true }),
    ).toBeVisible();
    await expect(
      previewTable.getByText("-$19.50", { exact: true }),
    ).toBeVisible();
    expect(
      await db
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.payee, "Preview-only bookstore")),
    ).toHaveLength(0);
    await page.screenshot({
      path: "/tmp/household-bank-connections.png",
      fullPage: true,
      animations: "disabled",
    });
    // The fixture activity preview is read-only; importing uses that same cached
    // provider snapshot through the real authenticated API, without a live call.
    await page.goto("/");
    expect(
      await page
        .locator(".metric-card")
        .filter({ hasText: "Cash available" })
        .locator(".metric-value")
        .textContent(),
    ).toBe(beforeCash);
    const householdAccounts = await db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.householdId, context.householdId));
    const checkingAccount = householdAccounts.find(
      (account) => account.type === "checking" && account.source !== "sample",
    )!;
    expect(checkingAccount).toBeTruthy();
    const origin = { origin: "http://localhost:3100" };
    const importPath = `/api/bank-connections/${connected.id}/import`;
    const importInput = {
      providerAccountRef: connected.accounts[0].ref,
      accountId: checkingAccount.id,
      startDate: new Date().toISOString().slice(0, 10),
    };
    expect(
      (
        await page.request.post(`${importPath}/preview`, {
          headers: origin,
          data: { ...importInput, accountId: foreignAccountId },
        })
      ).status(),
    ).toBe(404);
    const importPreviewResponse = await page.request.post(
      `${importPath}/preview`,
      { headers: origin, data: importInput },
    );
    expect(importPreviewResponse.status()).toBe(200);
    const importPreview = (await importPreviewResponse.json()) as {
      digest: string;
      rows: { ref: string; status: string; amountCents: number }[];
    };
    expect(importPreview.rows).toHaveLength(1);
    expect(importPreview.rows[0]).toMatchObject({
      status: "ready",
      amountCents: -1950,
    });
    expect(JSON.stringify(importPreview)).not.toContain(
      "private-provider-activity-id",
    );
    expect(JSON.stringify(importPreview)).not.toContain("fixture-pass");
    const importPayload = {
      ...importInput,
      digest: importPreview.digest,
      choices: [
        {
          ref: importPreview.rows[0].ref,
          kind: "expense",
          category: "Other",
        },
      ],
    };
    expect(
      (
        await page.request.post(`${importPath}/commit`, {
          headers: origin,
          data: { ...importPayload, digest: "0".repeat(64) },
        })
      ).status(),
    ).toBe(409);
    await page.goto("/settings");
    await page
      .getByText("Link account and import transactions", { exact: true })
      .click();
    await page
      .getByLabel("SimpleFIN account", { exact: true })
      .selectOption(importInput.providerAccountRef);
    await page
      .getByLabel("Ledger account", { exact: true })
      .selectOption(importInput.accountId);
    await page
      .getByLabel("First transaction date (UTC)", { exact: true })
      .fill(importInput.startDate);
    await page
      .getByRole("button", { name: "Preview import", exact: true })
      .click();
    await page
      .getByLabel("Classification for row 1: Preview-only bookstore", {
        exact: true,
      })
      .selectOption("expense");
    const [imported] = await Promise.all([
      page.waitForResponse((response) =>
        response.url().endsWith(`${importPath}/commit`),
      ),
      page
        .getByRole("button", { name: "Import 1 transaction", exact: true })
        .click(),
    ]);
    expect(imported.status()).toBe(200);
    expect(await imported.json()).toMatchObject({ inserted: 1, linked: true });
    await expect(
      page.getByRole("status").filter({ hasText: "Imported 1 transaction." }),
    ).toBeVisible();
    const [importedTransaction] = await db
      .select()
      .from(transactions)
      .where(eq(transactions.payee, "Preview-only bookstore"));
    expect(importedTransaction).toMatchObject({
      householdId: context.householdId,
      accountId: checkingAccount.id,
      amountCents: -1950,
      kind: "expense",
      category: "Other",
    });
    await page.goto("/");
    expect(
      await page
        .locator(".metric-card")
        .filter({ hasText: "Cash available" })
        .locator(".metric-value")
        .textContent(),
    ).not.toBe(beforeCash);
    const repeated = await page.request.post(`${importPath}/commit`, {
      headers: origin,
      data: importPayload,
    });
    expect(repeated.status()).toBe(200);
    expect(await repeated.json()).toMatchObject({ inserted: 0, linked: false });
    const editedImport = await page.request.patch(
      `/api/transactions/${importedTransaction.id}`,
      {
        headers: origin,
        data: {
          revision: importedTransaction.revision,
          payee: "Reviewed bookstore purchase",
          date: importedTransaction.date,
          amount: "19.50",
          kind: "expense",
          category: "Household books",
          notes: "Keep this correction when the provider row is seen again.",
          splits: [],
        },
      },
    );
    expect(editedImport.status()).toBe(200);
    const editedRevision = (await editedImport.json()).revision as number;
    const removedImport = await page.request.delete(
      `/api/transactions/${importedTransaction.id}`,
      { headers: origin, data: { revision: editedRevision } },
    );
    expect(removedImport.status()).toBe(200);
    const removedRevision = (await removedImport.json()).revision as number;
    const removedPreview = await page.request.post(`${importPath}/preview`, {
      headers: origin,
      data: importInput,
    });
    expect(removedPreview.status()).toBe(200);
    expect((await removedPreview.json()).rows[0].status).toBe("imported");
    const removedRetry = await page.request.post(`${importPath}/commit`, {
      headers: origin,
      data: importPayload,
    });
    expect(removedRetry.status()).toBe(200);
    expect(await removedRetry.json()).toMatchObject({
      inserted: 0,
      linked: false,
    });
    const [preservedImport] = await db
      .select()
      .from(transactions)
      .where(eq(transactions.id, importedTransaction.id));
    expect(preservedImport).toMatchObject({
      payee: "Reviewed bookstore purchase",
      category: "Household books",
      notes: "Keep this correction when the provider row is seen again.",
      revision: removedRevision,
    });
    expect(preservedImport.voidedAt).not.toBeNull();
    expect(
      await db
        .select({ id: transactions.id })
        .from(transactions)
        .where(eq(transactions.payee, "Preview-only bookstore")),
    ).toHaveLength(0);
    await db
      .update(bankConnections)
      .set({ lastAttemptAt: new Date(Date.now() - 2 * 60 * 60_000) })
      .where(eq(bankConnections.id, connected.id));
    const failed = await checkBankConnection(
      connected.id,
      context.householdId,
      { transport: async () => new Response("no access", { status: 403 }) },
    );
    expect(failed.status).toBe("needs_attention");
    expect(failed.accounts).toHaveLength(1);
    let started!: () => void, finish!: (r: Response) => void;
    const didStart = new Promise<void>((resolve) => {
      started = resolve;
    });
    const response = new Promise<Response>((resolve) => {
      finish = resolve;
    });
    await db
      .update(bankConnections)
      .set({ lastAttemptAt: new Date(Date.now() - 2 * 60 * 60_000) })
      .where(eq(bankConnections.id, connected.id));
    const checking = checkBankConnection(connected.id, context.householdId, {
      transport: async () => {
        started();
        return response;
      },
    });
    await didStart;
    const disconnected = await page.request.delete(
      `/api/bank-connections/${connected.id}`,
      { headers: { origin: "http://localhost:3100" } },
    );
    expect(disconnected.status()).toBe(200);
    finish(Response.json(payload));
    const after = await checking;
    expect(after.status).toBe("disconnected");
    expect(after.hasCredentials).toBe(false);
    await page.goto("/");
    expect(
      await page
        .locator(".metric-card")
        .filter({ hasText: "Cash available" })
        .locator(".metric-value")
        .textContent(),
    ).toBe(beforeCash);
  });
  await test.step("recover an account locally and revoke existing sessions", async () => {
    const newPassword = randomBytes(20).toString("hex");
    execFileSync(process.execPath, ["scripts/recover-account.mjs", email], {
      input: newPassword,
      env: process.env,
      stdio: ["pipe", "pipe", "pipe"],
    });
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
    const oldLogin = await request.post("/api/auth/sign-in/email", {
      headers: { origin: "http://localhost:3100" },
      data: { email, password },
    });
    expect(oldLogin.status()).toBe(401);
    await page.getByLabel("Email address", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(newPassword);
    const loginResponse = page.waitForResponse((r) =>
      r.url().endsWith("/api/auth/sign-in/email"),
    );
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    const response = await loginResponse;
    if (response.status() === 429) {
      await expect(
        page
          .getByRole("alert")
          .filter({ hasText: "Too many sign-in attempts" }),
      ).toBeVisible();
      const seconds = Number(response.headers()["x-retry-after"]) || 10;
      expect(seconds).toBeLessThanOrEqual(15);
      await new Promise((resolve) => setTimeout(resolve, (seconds + 1) * 1000));
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
    }
    await expect(
      page.getByRole("heading", { name: "Looking good, Alex." }),
    ).toBeVisible();
  });
  expect(errors).toEqual([]);
});
