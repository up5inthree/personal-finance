"use client";

import Link from "next/link";
import { useState } from "react";
import { money } from "@/lib/finance";
import { categories } from "@/lib/validation";
import { post } from "./forms";

export type BankImportLedgerAccount = {
  id: string;
  name: string;
  institution: string;
  type: string;
};

export type BankImportLink = {
  connectionId: string;
  providerAccountRef: string;
  accountId: string;
  startDate: string;
};

type ProviderAccount = {
  ref: string;
  name: string;
  institution: string;
  currency: string;
};

type ImportChoice = {
  ref: string;
  kind: "income" | "expense" | "transfer";
  category?: string;
};

type ImportPreview = {
  digest: string;
  from: string;
  through: string;
  rows: {
    ref: string;
    date: string;
    description: string;
    amountCents: number;
    status: "ready" | "possible_match" | "imported";
    matches: { date: string; payee: string; voided: boolean }[];
  }[];
};

type ImportResult = { inserted: number; linked: boolean };

function firstPreviewDate(through: string) {
  const date = new Date(`${through}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 29);
  return date.toISOString().slice(0, 10);
}

export function BankImport({
  connectionId,
  providerAccounts,
  ledgerAccounts,
  links,
  today,
  disabled,
  onBusyChange,
  onSaved,
}: {
  connectionId: string;
  providerAccounts: ProviderAccount[];
  ledgerAccounts: BankImportLedgerAccount[];
  links: BankImportLink[];
  today: string;
  disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onSaved: () => void;
}) {
  const [providerAccountRef, setProviderAccountRef] = useState("");
  const [accountId, setAccountId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [choices, setChoices] = useState<Record<string, ImportChoice>>({});
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"preview" | "commit" | null>(null);

  const availableSources = providerAccounts.filter(
    (account) => account.currency === "USD",
  );
  const sourceSelected = availableSources.some(
    (account) => account.ref === providerAccountRef,
  );
  const linked = links.find(
    (link) =>
      link.connectionId === connectionId &&
      link.providerAccountRef === providerAccountRef,
  );
  const eligibleAccounts = ledgerAccounts.filter((account) =>
    linked
      ? account.id === linked.accountId
      : !links.some((link) => link.accountId === account.id),
  );
  const targetAccountId = linked?.accountId ?? accountId;
  const effectiveStart = linked?.startDate ?? startDate;
  const canPreview =
    sourceSelected &&
    effectiveStart &&
    eligibleAccounts.some((account) => account.id === targetAccountId);
  const busy = disabled || pending !== null;
  const selected = Object.values(choices);
  const endpoint = `/api/bank-connections/${connectionId}/import`;
  const input = {
    providerAccountRef,
    accountId: targetAccountId,
    startDate: effectiveStart,
  };

  function clearReview() {
    setPreview(null);
    setChoices({});
    setResult(null);
    setError("");
  }

  async function previewImport() {
    if (!canPreview || busy) return;
    clearReview();
    setPending("preview");
    onBusyChange(true);
    try {
      setPreview(await post(`${endpoint}/preview`, input));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to preview the import.",
      );
    } finally {
      setPending(null);
      onBusyChange(false);
    }
  }

  async function commitImport() {
    if (!preview || !canPreview || busy || (linked && !selected.length)) return;
    setResult(null);
    setError("");
    setPending("commit");
    onBusyChange(true);
    try {
      const outcome: ImportResult = await post(`${endpoint}/commit`, {
        ...input,
        digest: preview.digest,
        choices: selected,
      });
      clearReview();
      setResult(outcome);
      onSaved();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to save the import.",
      );
    } finally {
      setPending(null);
      onBusyChange(false);
    }
  }

  function classify(ref: string, kind: ImportChoice["kind"] | "") {
    setChoices((previous) => {
      const next = { ...previous };
      if (kind === "") delete next[ref];
      else
        next[ref] =
          kind === "expense" ? { ref, kind, category: "Other" } : { ref, kind };
      return next;
    });
  }

  return (
    <details className="bank-import">
      <summary>Link account and import transactions</summary>
      {!availableSources.length ? (
        <p className="muted">
          Check the account preview to load eligible USD accounts.
        </p>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void previewImport();
          }}
        >
          <fieldset disabled={busy}>
            <div className="form-grid">
              <label>
                SimpleFIN account
                <select
                  aria-label="SimpleFIN account"
                  required
                  value={providerAccountRef}
                  onChange={(event) => {
                    setProviderAccountRef(event.target.value);
                    setAccountId("");
                    setStartDate("");
                    clearReview();
                  }}
                >
                  <option value="">Choose a SimpleFIN account</option>
                  {availableSources.map((account) => (
                    <option key={account.ref} value={account.ref}>
                      {account.name} · {account.institution}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Ledger account
                <select
                  aria-label="Ledger account"
                  required
                  value={targetAccountId}
                  disabled={!sourceSelected || Boolean(linked)}
                  onChange={(event) => {
                    setAccountId(event.target.value);
                    clearReview();
                  }}
                >
                  <option value="">Choose the matching ledger account</option>
                  {eligibleAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} · {account.institution} ·{" "}
                      {account.type === "credit" ? "credit card" : account.type}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                First transaction date (UTC)
                <input
                  aria-label="First transaction date (UTC)"
                  required
                  type="date"
                  value={effectiveStart}
                  min={linked ? undefined : firstPreviewDate(today)}
                  max={today}
                  disabled={!sourceSelected || Boolean(linked)}
                  onChange={(event) => {
                    setStartDate(event.target.value);
                    clearReview();
                  }}
                />
              </label>
            </div>
            {sourceSelected && !linked && !eligibleAccounts.length && (
              <p className="muted">
                Add an eligible USD account in{" "}
                <Link href="/accounts" className="text-button">
                  Accounts
                </Link>{" "}
                to link it here.
              </p>
            )}
            <p className="muted">
              {linked
                ? "This account is linked. Each preview covers up to 30 days of posted activity."
                : "Choose the first day of activity your opening balance does not already include. You can choose from the last 30 days. The account and date are fixed once linked."}
            </p>
            <button className="button secondary" disabled={!canPreview}>
              {pending === "preview" ? "Loading preview…" : "Preview import"}
            </button>
          </fieldset>
        </form>
      )}
      {result && (
        <p role="status" className="notice">
          {result.linked && "Account linked. "}
          {result.inserted > 0
            ? `Imported ${result.inserted} ${result.inserted === 1 ? "transaction" : "transactions"}.`
            : "No transactions were imported."}
          {result.inserted > 0 && (
            <>
              {" "}
              <Link href="/transactions" className="text-button">
                View transactions
              </Link>
            </>
          )}
        </p>
      )}
      {preview && (
        <section
          className="bank-import-review"
          aria-label="SimpleFIN import review"
          aria-busy={pending === "commit"}
        >
          <h4>Review posted activity</h4>
          <p className="muted">
            {preview.from} to {preview.through} (UTC)
          </p>
          {preview.rows.length ? (
            <>
              <p className="muted">
                Classify each row you want to save. Possible matches stay out of
                this import. Mark card payments and movements between accounts
                as transfers.
              </p>
              <div
                className="table-scroll bank-import-table"
                tabIndex={0}
                role="region"
                aria-label="Scrollable import review"
              >
                <table aria-label="Transactions to review">
                  <thead>
                    <tr>
                      <th scope="col">Date</th>
                      <th scope="col">Description</th>
                      <th scope="col" className="amount-cell">
                        Amount
                      </th>
                      <th scope="col">Classification</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row, index) => (
                      <tr key={row.ref}>
                        <td>{row.date}</td>
                        <td>{row.description}</td>
                        <td className="amount-cell">
                          {money(row.amountCents)}
                        </td>
                        <td>
                          {row.status === "ready" ? (
                            <>
                              <select
                                aria-label={`Classification for row ${index + 1}: ${row.description}`}
                                value={choices[row.ref]?.kind ?? ""}
                                disabled={busy}
                                onChange={(event) =>
                                  classify(
                                    row.ref,
                                    event.target.value as
                                      ImportChoice["kind"] | "",
                                  )
                                }
                              >
                                <option value="">Skip</option>
                                {row.amountCents > 0 && (
                                  <option value="income">Income</option>
                                )}
                                <option value="expense">
                                  {row.amountCents > 0 ? "Refund" : "Expense"}
                                </option>
                                <option value="transfer">
                                  Transfer or card payment
                                </option>
                              </select>
                              {choices[row.ref]?.kind === "expense" && (
                                <select
                                  aria-label={`Category for row ${index + 1}: ${row.description}`}
                                  value={choices[row.ref].category}
                                  disabled={busy}
                                  onChange={(event) => {
                                    const category = event.target.value;
                                    setChoices((previous) => ({
                                      ...previous,
                                      [row.ref]: {
                                        ...previous[row.ref],
                                        category,
                                      },
                                    }));
                                  }}
                                >
                                  {categories
                                    .filter((category) => category !== "Income")
                                    .map((category) => (
                                      <option key={category}>{category}</option>
                                    ))}
                                </select>
                              )}
                            </>
                          ) : row.status === "imported" ? (
                            <span className="muted">Already imported</span>
                          ) : (
                            <>
                              <strong>Possible duplicate</strong>
                              {row.matches
                                .slice(0, 2)
                                .map((match, matchIndex) => (
                                  <small className="muted" key={matchIndex}>
                                    {match.date} · {match.payee}
                                    {match.voided && " (removed)"}
                                  </small>
                                ))}
                              {row.matches.length > 2 && (
                                <small className="muted">
                                  +{row.matches.length - 2} more matches
                                </small>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="muted">
              SimpleFIN returned no posted transactions in this date range.
            </p>
          )}
          <div className="bank-import-confirm">
            <span role="status" className="muted">
              {selected.length} selected
              {!linked &&
                selected.length > 0 &&
                " · The account will be linked when you import"}
            </span>
            <button
              type="button"
              className="button"
              disabled={
                busy || !canPreview || (Boolean(linked) && !selected.length)
              }
              onClick={() => void commitImport()}
            >
              {pending === "commit"
                ? "Saving…"
                : selected.length
                  ? `Import ${selected.length} ${selected.length === 1 ? "transaction" : "transactions"}`
                  : linked
                    ? "Import transactions"
                    : "Link account"}
            </button>
          </div>
        </section>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </details>
  );
}
