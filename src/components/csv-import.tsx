"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, FileUp, RefreshCw } from "lucide-react";
import { post } from "./forms";
import { money } from "@/lib/finance";
import {
  MAX_CSV_BYTES,
  readCsv,
  type CsvChoice,
  type CsvInput,
  type CsvMapping,
  type CsvPreview,
} from "@/lib/csv";

const defaultMapping: CsvMapping = {
  date: 0,
  payee: 1,
  dateFormat: "iso",
  amountMode: "signed",
  amount: null,
  debit: null,
  credit: null,
  positiveMeans: "in",
  sourceId: null,
  category: null,
};
type Result = { inserted: number; skipped: number; alreadyImported: boolean };
const statusLabel = {
  ready: "New",
  match: "Similar transaction",
  duplicate: "Duplicate ID",
  invalid: "Invalid row",
  conflict: "ID conflict",
};

export function CsvImport({
  accounts,
}: {
  accounts: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [csv, setCsv] = useState(""),
    [filename, setFilename] = useState(""),
    [headers, setHeaders] = useState<string[]>([]),
    [mapping, setMapping] = useState<CsvMapping>(defaultMapping);
  const [preview, setPreview] = useState<CsvPreview | null>(null),
    [choices, setChoices] = useState<CsvChoice[]>([]),
    [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [result, setResult] = useState<Result | null>(null),
    [page, setPage] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null),
    readSequence = useRef(0);
  function clearPreview() {
    setPreview(null);
    setChoices([]);
    setReviewed(false);
    setResult(null);
    setError("");
    setPage(0);
  }
  function changeMapping<K extends keyof CsvMapping>(
    key: K,
    value: CsvMapping[K],
  ) {
    setMapping((old) => ({ ...old, [key]: value }));
    clearPreview();
  }
  async function selectFile(file?: File) {
    const sequence = ++readSequence.current;
    clearPreview();
    setCsv("");
    setHeaders([]);
    setFilename("");
    if (!file) return;
    if (file.size > MAX_CSV_BYTES) {
      setError("Choose a CSV file no larger than 1 MB.");
      return;
    }
    setBusy(true);
    try {
      const text = new TextDecoder("utf-8", { fatal: true }).decode(
        await file.arrayBuffer(),
      );
      if (sequence !== readSequence.current) return;
      const parsed = readCsv(text);
      const find = (names: string[]) => {
        const index = parsed.headers.findIndex((h) =>
          names.includes(h.toLowerCase().replace(/[^a-z0-9]/g, "")),
        );
        return index < 0 ? null : index;
      };
      const date = find([
        "date",
        "transactiondate",
        "posteddate",
        "postingdate",
      ]);
      const payee = find(["payee", "description", "merchant", "name", "memo"]);
      const amount = find(["amount", "transactionamount"]),
        debit = find(["debit", "debits", "withdrawal", "withdrawals"]),
        credit = find(["credit", "credits", "deposit", "deposits"]);
      const dateColumn = date ?? 0;
      setMapping({
        ...defaultMapping,
        date: dateColumn,
        payee: payee ?? 1,
        dateFormat: /^\d{1,2}\//.test(parsed.records[0][dateColumn])
          ? "us"
          : "iso",
        amount,
        debit,
        credit,
        amountMode: debit !== null && credit !== null ? "split" : "signed",
        sourceId: find(["id", "transactionid", "referenceid", "reference"]),
        category: find(["category"]),
      });
      setCsv(text);
      setFilename(file.name);
      setHeaders(parsed.headers);
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Save the file as UTF-8 CSV, then try again."
          : err instanceof Error
            ? err.message
            : "Unable to read this CSV.",
      );
    } finally {
      if (sequence === readSequence.current) setBusy(false);
    }
  }
  function columnSelect(
    key:
      | "date"
      | "payee"
      | "amount"
      | "debit"
      | "credit"
      | "sourceId"
      | "category",
    label: string,
    optional = false,
  ) {
    return (
      <label>
        {label}
        <select
          aria-label={label}
          value={mapping[key] ?? ""}
          required={!optional}
          onChange={(e) => {
            if (e.target.value === "" && (key === "date" || key === "payee"))
              return;
            changeMapping(
              key,
              e.target.value === "" ? null : Number(e.target.value),
            );
          }}
        >
          <option value="">
            {optional ? "Not included" : "Choose a column"}
          </option>
          {headers.map((h, i) => (
            <option key={i} value={i}>
              {h} · column {i + 1}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function updateChoice(index: number, values: Partial<CsvChoice>) {
    setChoices((old) =>
      old.map((choice, i) => {
        if (i !== index) return choice;
        const updated = { ...choice, ...values };
        if (updated.kind === "income") updated.category = "Income";
        else if (updated.kind === "transfer") updated.category = "Transfer";
        else if (
          values.kind &&
          ["Income", "Transfer"].includes(choice.category)
        )
          updated.category = preview?.rows[i].category.slice(0, 60) || "Other";
        return updated;
      }),
    );
    setReviewed(false);
  }
  const totalPages = preview ? Math.ceil(preview.rows.length / 50) : 0;
  const unresolved = choices.filter((c) => c.action === "review").length;
  const selected = choices.filter((c) => c.action === "import").length;
  const requestBody: CsvInput = { accountId, csv, filename, mapping };
  return (
    <>
      <Link className="text-button" href="/transactions">
        <ArrowLeft size={15} />
        Back to transactions
      </Link>
      <div className="page-heading">
        <div>
          <span className="eyebrow">BRING THE DETAILS TOGETHER</span>
          <h1>
            Import transactions<span className="heading-dot">.</span>
          </h1>
          <p className="muted">
            Choose a file, check the columns, then review before saving.
          </p>
        </div>
      </div>
      <section className="panel import-setup">
        <h2>1. Choose your account and file</h2>
        <p className="muted">
          USD, UTF-8, comma-separated CSV. Up to 1 MB and 5,000 transactions.
          Your file is used for this import and isn’t stored.
        </p>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            setResult(null);
            try {
              const p: CsvPreview = await post(
                "/api/imports/preview",
                requestBody,
              );
              setPreview(p);
              setChoices(
                p.rows.map((row) => ({
                  row: row.row,
                  action:
                    row.status === "ready"
                      ? "import"
                      : row.status === "duplicate"
                        ? "skip"
                        : "review",
                  kind: row.kind,
                  category:
                    row.kind === "income"
                      ? "Income"
                      : row.category.slice(0, 60) || "Other",
                })),
              );
              setReviewed(false);
              setPage(0);
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : "Unable to preview this file.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy}>
            <div className="form-grid">
              <label>
                Import into account
                <select
                  aria-label="Import into account"
                  value={accountId}
                  onChange={(e) => {
                    setAccountId(e.target.value);
                    clearPreview();
                  }}
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                CSV file
                <input
                  ref={fileRef}
                  aria-label="CSV file"
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => selectFile(e.target.files?.[0])}
                />
              </label>
            </div>
            {headers.length > 0 && (
              <>
                <h3>2. Match your columns</h3>
                <p className="muted">
                  Check the file’s amount signs and date format. Use the account
                  balance from before these transactions as your starting
                  balance.
                </p>
                <div className="import-mapping-grid">
                  {columnSelect("date", "Date column")}
                  {columnSelect("payee", "Description column")}
                  <label>
                    Date format
                    <select
                      aria-label="Date format"
                      value={mapping.dateFormat}
                      onChange={(e) =>
                        changeMapping(
                          "dateFormat",
                          e.target.value as CsvMapping["dateFormat"],
                        )
                      }
                    >
                      <option value="iso">Year-month-day (2026-11-09)</option>
                      <option value="us">Month/day/year (11/09/2026)</option>
                    </select>
                  </label>
                  <label>
                    Amount columns
                    <select
                      aria-label="Amount columns"
                      value={mapping.amountMode}
                      onChange={(e) =>
                        changeMapping(
                          "amountMode",
                          e.target.value as CsvMapping["amountMode"],
                        )
                      }
                    >
                      <option value="signed">One signed amount column</option>
                      <option value="split">
                        Separate debit and credit columns
                      </option>
                    </select>
                  </label>
                  {mapping.amountMode === "signed" ? (
                    <>
                      {columnSelect("amount", "Amount column")}
                      <label>
                        Positive amounts mean
                        <select
                          aria-label="Positive amounts mean"
                          value={mapping.positiveMeans}
                          onChange={(e) =>
                            changeMapping(
                              "positiveMeans",
                              e.target.value as CsvMapping["positiveMeans"],
                            )
                          }
                        >
                          <option value="in">Money coming in</option>
                          <option value="out">
                            Money going out (some credit card exports)
                          </option>
                        </select>
                      </label>
                    </>
                  ) : (
                    <>
                      {columnSelect("debit", "Debit column")}
                      {columnSelect("credit", "Credit column")}
                    </>
                  )}
                  {columnSelect("sourceId", "Bank transaction ID column", true)}
                  {columnSelect("category", "Category column", true)}
                </div>
                <button className="button" disabled={busy || !csv}>
                  <FileUp size={16} />
                  {busy ? "Reading…" : "Preview import"}
                </button>
              </>
            )}
          </fieldset>
        </form>
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
      </section>
      {result && (
        <section className="panel import-success" role="status">
          <Check size={25} />
          <h2>
            {result.alreadyImported
              ? "This file was already processed."
              : "Your transactions are in."}
          </h2>
          <p>
            {result.inserted} added · {result.skipped} skipped.{" "}
            {result.alreadyImported
              ? "Your existing records were preserved."
              : "The full reviewed import was saved together."}
          </p>
          <div className="inline-actions">
            <Link className="button" href="/transactions">
              View transactions
              <ArrowRight size={16} />
            </Link>
            <button
              className="button secondary"
              onClick={() => {
                clearPreview();
                setCsv("");
                setHeaders([]);
                setFilename("");
                if (fileRef.current) fileRef.current.value = "";
              }}
            >
              Import another file
            </button>
          </div>
        </section>
      )}
      {preview && !result && (
        <section className="panel import-review">
          <div className="panel-heading">
            <div>
              <h2>3. Review {filename}</h2>
              <p className="muted">
                {preview.rows.length} data rows · {selected} selected ·{" "}
                {unresolved} need review
              </p>
            </div>
            <span className="pill">Nothing saved yet</span>
          </div>
          {preview.alreadyImported ? (
            <div className="notice">
              This exact file was already processed for this account. Renaming
              it won’t import it again. Existing transactions and previous skip
              decisions are preserved.
              <div>
                <Link className="text-button" href="/transactions">
                  See transactions
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          ) : (
            <>
              <p className="import-explanation">
                Mark transfers and card payments as Transfers, and returned
                purchases as Refunds. Each imported row updates only this
                account; no second transfer entry is created. Similar-looking
                entries without a matching bank ID need your decision.
              </p>
              <p className="import-scroll-hint">
                Scroll across the table to review amounts, types, and actions.
              </p>
              <div className="import-bulk-actions">
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => {
                    setChoices((old) =>
                      old.map((c, i) =>
                        preview.rows[i].status === "match"
                          ? { ...c, action: "skip" }
                          : c,
                      ),
                    );
                    setReviewed(false);
                  }}
                >
                  Skip all similar matches
                </button>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => {
                    setChoices((old) =>
                      old.map((c, i) =>
                        ["invalid", "conflict"].includes(preview.rows[i].status)
                          ? { ...c, action: "skip" }
                          : c,
                      ),
                    );
                    setReviewed(false);
                  }}
                >
                  Skip invalid or conflicting rows
                </button>
              </div>
              <div className="table-scroll">
                <table className="import-table">
                  <thead>
                    <tr>
                      <th>Row / date</th>
                      <th>Description / category</th>
                      <th className="amount-cell">Amount</th>
                      <th>Type</th>
                      <th>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows
                      .slice(page * 50, (page + 1) * 50)
                      .map((row, offset) => {
                        const index = page * 50 + offset,
                          choice = choices[index];
                        return (
                          <tr key={row.row}>
                            <td>
                              <span className="muted">Row {row.row}</span>
                              <br />
                              {row.date || "Invalid date"}
                            </td>
                            <td>
                              <strong>
                                {row.payee || "Missing description"}
                              </strong>
                              <input
                                aria-label={`Category for row ${row.row}`}
                                maxLength={60}
                                value={choice.category}
                                disabled={
                                  busy ||
                                  choice.action !== "import" ||
                                  ["income", "transfer"].includes(choice.kind)
                                }
                                onChange={(e) =>
                                  updateChoice(index, {
                                    category: e.target.value,
                                  })
                                }
                              />
                              {[...row.errors, ...row.warnings].map(
                                (message, i) => (
                                  <small
                                    className={
                                      row.errors.includes(message)
                                        ? "import-error"
                                        : "muted"
                                    }
                                    key={i}
                                  >
                                    {message}
                                  </small>
                                ),
                              )}
                            </td>
                            <td className="amount-cell">
                              {row.amountCents === 0 && row.status === "invalid"
                                ? "—"
                                : money(row.amountCents)}
                            </td>
                            <td>
                              <select
                                aria-label={`Type for row ${row.row}`}
                                disabled={
                                  busy ||
                                  ["invalid", "conflict", "duplicate"].includes(
                                    row.status,
                                  )
                                }
                                value={choice.kind}
                                onChange={(e) =>
                                  updateChoice(index, {
                                    kind: e.target.value as CsvChoice["kind"],
                                  })
                                }
                              >
                                {row.amountCents > 0 ? (
                                  <>
                                    <option value="income">Income</option>
                                    <option value="refund">Refund</option>
                                  </>
                                ) : (
                                  <option value="expense">Expense</option>
                                )}
                                <option value="transfer">
                                  Transfer / card payment
                                </option>
                              </select>
                            </td>
                            <td>
                              <span
                                className={`pill ${row.status !== "ready" ? "sample-pill" : ""}`}
                              >
                                {statusLabel[row.status]}
                              </span>
                              <select
                                aria-label={`Action for row ${row.row}`}
                                value={choice.action}
                                disabled={busy || row.status === "duplicate"}
                                onChange={(e) =>
                                  updateChoice(index, {
                                    action: e.target
                                      .value as CsvChoice["action"],
                                  })
                                }
                              >
                                <option value="review">Choose an action</option>
                                {!["invalid", "conflict", "duplicate"].includes(
                                  row.status,
                                ) && (
                                  <option value="import">
                                    {row.status === "match"
                                      ? "Import as another transaction"
                                      : "Import"}
                                  </option>
                                )}
                                <option value="skip">Skip</option>
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
              {totalPages > 1 && (
                <div className="import-pagination">
                  <button
                    className="button secondary"
                    disabled={busy || page === 0}
                    onClick={() => setPage(page - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    Page {page + 1} of {totalPages}
                  </span>
                  <button
                    className="button secondary"
                    disabled={busy || page + 1 === totalPages}
                    onClick={() => setPage(page + 1)}
                  >
                    Next
                  </button>
                </div>
              )}
              <div className="import-confirm">
                <p>
                  {selected} to import ·{" "}
                  {preview.rows.length - selected - unresolved} to skip
                  {unresolved > 0 ? ` · ${unresolved} unresolved` : ""}
                </p>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={reviewed}
                    disabled={busy}
                    onChange={(e) => setReviewed(e.target.checked)}
                  />
                  I checked transfers, refunds, and the starting balance for
                  this account.
                </label>
                <button
                  className="button"
                  disabled={
                    busy ||
                    !reviewed ||
                    unresolved > 0 ||
                    choices.some(
                      (c) => c.action === "import" && !c.category.trim(),
                    )
                  }
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      const response = await post("/api/imports/commit", {
                        ...requestBody,
                        choices,
                        digest: preview.digest,
                        reviewed,
                      });
                      setResult(response);
                      router.refresh();
                    } catch (err) {
                      setError(
                        err instanceof Error
                          ? err.message
                          : "Unable to save this import.",
                      );
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {busy ? <RefreshCw size={16} /> : <Check size={16} />}{" "}
                  {busy ? "Saving…" : `Save reviewed import (${selected} new)`}
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </>
  );
}
