"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Search,
} from "lucide-react";
import { money } from "@/lib/finance";
import type { TransactionView } from "@/lib/transaction-edit";
import { TransactionEditor, changeTransaction } from "./transaction-editor";
export function TransactionList({
  rows,
  accounts,
  searchable = false,
  removedRows = [],
  today,
}: {
  rows: TransactionView[];
  accounts: { id: string; name: string }[];
  searchable?: boolean;
  removedRows?: TransactionView[];
  today: string;
}) {
  const [search, setSearch] = useState(""),
    [account, setAccount] = useState("");
  const [view, setView] = useState("active"),
    [editing, setEditing] = useState<TransactionView | null>(null),
    [error, setError] = useState(""),
    [restoring, setRestoring] = useState("");
  const router = useRouter();
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const filtered = (view === "removed" ? removedRows : rows).filter(
    (r) =>
      (!account || r.accountId === account) &&
      `${r.payee} ${r.category} ${names.get(r.accountId)}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  return (
    <>
      {editing && (
        <TransactionEditor
          key={`${editing.id}:${editing.revision}`}
          row={editing}
          today={today}
          onClose={() => setEditing(null)}
        />
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {searchable && (
        <div className="table-tools">
          <label className="search-field">
            <Search size={17} />
            <input
              aria-label="Search transactions"
              placeholder="Search transactions…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <select
            aria-label="Filter by account"
            value={account}
            onChange={(e) => setAccount(e.target.value)}
          >
            <option value="">All accounts</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <span className="muted result-count">
            {filtered.length} transactions
          </span>
          <select
            aria-label="Transaction status"
            value={view}
            onChange={(e) => setView(e.target.value)}
          >
            <option value="active">Active transactions</option>
            <option value="removed">Removed transactions</option>
          </select>
        </div>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Transaction</th>
              <th>Category</th>
              <th>Account</th>
              <th>Date</th>
              <th className="amount-cell">Amount</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((row) => (
              <tr key={row.id}>
                <td>
                  <div className="payee">
                    <span
                      className={`transaction-icon ${row.kind}`}
                      aria-hidden="true"
                    >
                      {row.kind === "income" ||
                      (row.kind === "expense" && row.amountCents > 0) ? (
                        <ArrowDownLeft size={17} />
                      ) : row.kind === "transfer" ? (
                        <ArrowLeftRight size={17} />
                      ) : (
                        <ArrowUpRight size={17} />
                      )}
                    </span>
                    {view === "removed" ? (
                      <strong>{row.payee}</strong>
                    ) : (
                      <button
                        className="payee-button"
                        onClick={() => setEditing(row)}
                        aria-label={`Edit ${row.payee}`}
                      >
                        {row.payee}
                      </button>
                    )}
                    {row.kind === "expense" && row.amountCents > 0 && (
                      <span className="category-tag">Refund</span>
                    )}
                  </div>
                </td>
                <td>
                  <span className="category-tag">{row.category}</span>
                  {row.splits.length > 0 && (
                    <small className="split-summary">
                      {row.splits
                        .map(
                          (s) =>
                            `${s.category} ${money(Math.abs(s.amountCents))}`,
                        )
                        .join(" · ")}
                    </small>
                  )}
                  {row.notes && (
                    <small className="transaction-note">{row.notes}</small>
                  )}
                </td>
                <td className="muted">{names.get(row.accountId)}</td>
                <td className="muted date-cell">
                  {new Date(row.date + "T12:00:00Z").toLocaleDateString(
                    "en-US",
                    { month: "short", day: "numeric", timeZone: "UTC" },
                  )}
                </td>
                <td
                  className={`amount-cell ${row.kind === "income" ? "positive" : ""}`}
                >
                  {row.amountCents > 0 ? "+" : ""}
                  {money(row.amountCents)}
                  {view === "removed" && (
                    <button
                      className="text-button restore-transaction"
                      disabled={!!restoring}
                      onClick={async () => {
                        setRestoring(row.id);
                        setError("");
                        try {
                          await changeTransaction(
                            `/api/transactions/${row.id}/restore`,
                            "POST",
                            { revision: row.revision },
                          );
                          router.refresh();
                        } catch (err) {
                          setError(
                            err instanceof Error
                              ? err.message
                              : "Unable to restore.",
                          );
                        } finally {
                          setRestoring("");
                        }
                      }}
                    >
                      Restore
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!filtered.length && (
          <div className="empty-table">
            <Search size={24} />
            <h3>
              {rows.length ? "No matching transactions" : "A fresh start"}
            </h3>
            <p>
              {rows.length
                ? "Try another search or account."
                : "Add your first transaction to start seeing the full picture."}
            </p>
          </div>
        )}
      </div>
    </>
  );
}
