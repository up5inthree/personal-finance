"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, X } from "lucide-react";
import { money, parseMoney } from "@/lib/finance";
import type { TransactionView } from "@/lib/transaction-edit";

export async function changeTransaction(
  path: string,
  method: string,
  body: unknown,
) {
  const response = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error ?? "Unable to update this transaction.");
  return result;
}
export function TransactionEditor({
  row,
  today,
  onClose,
}: {
  row: TransactionView;
  today: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [removing, setRemoving] = useState(false);
  const [kind, setKind] = useState(
    row.kind === "expense" && row.amountCents > 0 ? "refund" : row.kind,
  );
  const [amount, setAmount] = useState(
    (Math.abs(row.amountCents) / 100).toFixed(2),
  );
  const [category, setCategory] = useState(
    row.category === "Split" ? "Other" : row.category,
  );
  const [splits, setSplits] = useState(
    row.splits.map((s) => ({
      category: s.category,
      amount: (Math.abs(s.amountCents) / 100).toFixed(2),
    })),
  );
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  let splitTotal = 0;
  try {
    splitTotal = splits.reduce((sum, s) => sum + parseMoney(s.amount), 0);
  } catch {
    splitTotal = 0;
  }
  return (
    <dialog
      ref={dialog}
      className="modal transaction-editor"
      aria-label="Edit transaction"
      onClose={onClose}
    >
      <div className="modal-heading">
        <div>
          <h2>{removing ? "Remove this transaction?" : "Edit transaction"}</h2>
          <p className="muted">
            {row.transferId
              ? "Both linked transfer entries will change together."
              : "Keep the details in the right place."}
          </p>
        </div>
        <button
          className="icon-button"
          aria-label="Close editor"
          onClick={onClose}
          disabled={busy}
        >
          <X size={20} />
        </button>
      </div>
      {removing ? (
        <>
          <p className="muted">
            {row.transferId
              ? "Both entries of this transfer will be removed from your balances and reports."
              : "This transaction will be removed from your balances and reports."}{" "}
            You can restore it from the Removed view.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button
              className="button secondary"
              onClick={() => {
                setRemoving(false);
                setError("");
              }}
              disabled={busy}
            >
              Keep transaction
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  await changeTransaction(
                    `/api/transactions/${row.id}`,
                    "DELETE",
                    { revision: row.revision },
                  );
                  onClose();
                  router.refresh();
                } catch (err) {
                  setError(
                    err instanceof Error ? err.message : "Unable to remove.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Removing…" : "Confirm removal"}
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const fields = Object.fromEntries(
              new FormData(event.currentTarget),
            );
            setBusy(true);
            setError("");
            try {
              await changeTransaction(`/api/transactions/${row.id}`, "PATCH", {
                ...fields,
                revision: row.revision,
                amount,
                kind,
                category:
                  kind === "income"
                    ? "Income"
                    : kind === "transfer"
                      ? "Transfer"
                      : splits.length
                        ? "Split"
                        : fields.category,
                splits: ["expense", "refund"].includes(kind) ? splits : [],
              });
              onClose();
              router.refresh();
            } catch (err) {
              setError(
                err instanceof Error ? err.message : "Unable to save changes.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy}>
            <label>
              Description
              <input
                name="payee"
                aria-label="Description"
                defaultValue={row.payee}
                maxLength={120}
                required
              />
            </label>
            <div className="form-grid">
              <label>
                Date
                <input
                  name="date"
                  type="date"
                  defaultValue={row.date}
                  max={today}
                  required
                />
              </label>
              <label>
                Amount (USD)
                <input
                  aria-label="Amount (USD)"
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  pattern="[0-9]{1,9}(\.[0-9]{1,2})?"
                  required
                />
              </label>
            </div>
            <div className="form-grid">
              <label>
                Transaction type
                <select
                  aria-label="Transaction type"
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value as typeof kind);
                    if (["income", "transfer"].includes(e.target.value))
                      setSplits([]);
                  }}
                  disabled={!!row.transferId}
                >
                  {row.transferId ? (
                    <option value="transfer">
                      Linked transfer / card payment
                    </option>
                  ) : (
                    <>
                      <option value="expense">Expense</option>
                      <option value="refund">Refund</option>
                      <option value="income">Income</option>
                      <option value="transfer">Transfer / card payment</option>
                    </>
                  )}
                </select>
              </label>
              <label>
                Category
                <input
                  name="category"
                  aria-label="Category"
                  value={
                    splits.length
                      ? "Split"
                      : kind === "income"
                        ? "Income"
                        : kind === "transfer"
                          ? "Transfer"
                          : category
                  }
                  onChange={(event) => setCategory(event.target.value)}
                  maxLength={60}
                  required
                  disabled={
                    !!splits.length || ["income", "transfer"].includes(kind)
                  }
                />
              </label>
            </div>
            {kind === "transfer" && (
              <p className="muted editor-help">
                Direction stays {row.amountCents < 0 ? "out of" : "into"} this
                account.
                {row.transferId
                  ? " The opposite entry is updated automatically."
                  : " This is a single imported entry; no other account is changed."}
              </p>
            )}
            {["expense", "refund"].includes(kind) && (
              <section className="split-editor">
                <div className="split-heading">
                  <h3>Split across categories</h3>
                  {!splits.length && (
                    <button
                      type="button"
                      className="text-button"
                      onClick={() =>
                        setSplits([
                          {
                            category:
                              row.category === "Split" ? "Other" : row.category,
                            amount: "",
                          },
                          { category: "Other", amount: "" },
                        ])
                      }
                    >
                      <Plus size={14} />
                      Add split
                    </button>
                  )}
                </div>
                {splits.map((split, i) => (
                  <div className="split-row" key={i}>
                    <label>
                      Category {i + 1}
                      <input
                        aria-label={`Split category ${i + 1}`}
                        value={split.category}
                        maxLength={60}
                        required
                        onChange={(e) =>
                          setSplits((old) =>
                            old.map((s, j) =>
                              j === i ? { ...s, category: e.target.value } : s,
                            ),
                          )
                        }
                      />
                    </label>
                    <label>
                      Amount {i + 1}
                      <input
                        aria-label={`Split amount ${i + 1}`}
                        value={split.amount}
                        inputMode="decimal"
                        pattern="[0-9]{1,9}(\.[0-9]{1,2})?"
                        required
                        onChange={(e) =>
                          setSplits((old) =>
                            old.map((s, j) =>
                              j === i ? { ...s, amount: e.target.value } : s,
                            ),
                          )
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Remove split ${i + 1}`}
                      onClick={() =>
                        setSplits((old) => old.filter((_, j) => j !== i))
                      }
                    >
                      <X size={17} />
                    </button>
                  </div>
                ))}
                {splits.length > 0 && (
                  <>
                    <p className="muted">
                      Split total: {money(splitTotal)} · Transaction:{" "}
                      {amount ? `$${amount}` : "—"}
                    </p>
                    <div className="inline-actions">
                      <button
                        className="text-button"
                        type="button"
                        disabled={splits.length >= 20}
                        onClick={() =>
                          setSplits((old) => [
                            ...old,
                            { category: "Other", amount: "" },
                          ])
                        }
                      >
                        <Plus size={14} />
                        Add category
                      </button>
                      <button
                        className="text-button"
                        type="button"
                        onClick={() => setSplits([])}
                      >
                        Remove all splits
                      </button>
                    </div>
                  </>
                )}
              </section>
            )}
            <label>
              Notes
              <textarea
                name="notes"
                aria-label="Notes"
                defaultValue={row.notes}
                maxLength={2000}
                rows={3}
                placeholder="Anything you want to remember…"
              />
            </label>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <div className="modal-actions edit-actions">
              <button
                type="button"
                className="text-button remove-transaction"
                onClick={() => {
                  setRemoving(true);
                  setError("");
                }}
              >
                <Trash2 size={14} />
                Remove
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={onClose}
              >
                Cancel
              </button>
              <button className="button">
                {busy ? "Saving…" : "Save changes"}
              </button>
            </div>
          </fieldset>
        </form>
      )}
    </dialog>
  );
}
