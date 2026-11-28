"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, X, ArrowUpRight, UserPlus, Sparkles, Copy } from "lucide-react";
import { categories } from "@/lib/validation";

export async function post(path: string, body: unknown) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok)
    throw new Error(result.error ?? "Unable to save. Please try again.");
  return result;
}
function Modal({
  title,
  subtitle,
  children,
  trigger,
}: {
  title: string;
  subtitle: string;
  children: (close: () => void) => React.ReactNode;
  trigger: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (open) ref.current?.showModal();
    else ref.current?.close();
  }, [open]);
  return (
    <>
      <button className="button" onClick={() => setOpen(true)}>
        {trigger}
      </button>
      <dialog
        ref={ref}
        className="modal"
        aria-label={title}
        onClose={() => setOpen(false)}
      >
        <div className="modal-heading">
          <div>
            <h2>{title}</h2>
            <p className="muted">{subtitle}</p>
          </div>
          <button
            className="icon-button"
            aria-label="Close dialog"
            onClick={() => setOpen(false)}
          >
            <X size={20} />
          </button>
        </div>
        {children(() => setOpen(false))}
      </dialog>
    </>
  );
}
export function AddAccount() {
  const router = useRouter(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal
      title="Add an account"
      subtitle="Choose a starting balance for your records."
      trigger={
        <>
          <Plus size={17} />
          Add account
        </>
      }
    >
      {(close) => (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            setBusy(true);
            setError("");
            try {
              await post(
                "/api/accounts",
                Object.fromEntries(new FormData(form)),
              );
              form.reset();
              close();
              router.refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Unable to save.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Account name
            <input
              name="name"
              placeholder="Everyday checking"
              required
              maxLength={80}
            />
          </label>
          <label>
            Institution
            <input
              name="institution"
              placeholder="Your bank or credit union"
              maxLength={80}
            />
          </label>
          <div className="form-grid">
            <label>
              Account type
              <select aria-label="Account type" name="type">
                <option value="checking">Checking</option>
                <option value="savings">Savings</option>
                <option value="credit">Credit card</option>
                <option value="loan">Loan</option>
                <option value="cash">Cash</option>
              </select>
            </label>
            <label>
              Ownership
              <select aria-label="Ownership" name="ownership">
                <option value="joint">Joint</option>
                <option value="mine">Primary member</option>
                <option value="partner">Partner</option>
              </select>
            </label>
          </div>
          <label>
            Opening balance (USD)
            <input
              aria-label="Opening balance (USD)"
              name="openingBalance"
              inputMode="decimal"
              placeholder="0.00"
              required
              pattern="-?[0-9]{1,9}(\.[0-9]{1,2})?"
            />
            <small>
              Use the balance before the transactions you’ll record. Enter debt
              as a positive amount owed. A minus sign indicates an overdraft or
              a credit on a debt account.
            </small>
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="button secondary" onClick={close}>
              Cancel
            </button>
            <button className="button" disabled={busy}>
              {busy ? "Saving…" : "Save account"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
export function AddTransaction({
  accounts,
  today,
}: {
  accounts: { id: string; name: string }[];
  today: string;
}) {
  const router = useRouter(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [kind, setKind] = useState("expense");
  if (!accounts.length) return null;
  return (
    <Modal
      title="Add a transaction"
      subtitle="A small update. A clearer picture."
      trigger={
        <>
          <Plus size={17} />
          Add transaction
        </>
      }
    >
      {(close) => (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            const form = event.currentTarget;
            setBusy(true);
            setError("");
            try {
              await post("/api/transactions", {
                ...Object.fromEntries(new FormData(form)),
                category:
                  kind === "income"
                    ? "Income"
                    : kind === "transfer"
                      ? "Other"
                      : new FormData(form).get("category"),
              });
              form.reset();
              setKind("expense");
              close();
              router.refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Unable to save.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="form-grid">
            <label>
              Transaction type
              <select
                aria-label="Transaction type"
                name="kind"
                value={kind}
                onChange={(e) => setKind(e.target.value)}
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="transfer">Transfer / card payment</option>
              </select>
            </label>
            <label>
              Amount (USD)
              <input
                name="amount"
                inputMode="decimal"
                required
                placeholder="0.00"
                pattern="[0-9]{1,9}(\.[0-9]{1,2})?"
              />
            </label>
          </div>
          <label>
            {kind === "transfer" ? "From account" : "Account"}
            <select
              aria-label={kind === "transfer" ? "From account" : "Account"}
              name="accountId"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          {kind === "transfer" && (
            <label>
              To account
              <select
                aria-label="To account"
                name="destinationAccountId"
                defaultValue=""
                required
              >
                <option value="" disabled>
                  Choose a destination
                </option>
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
              <small>
                Transfers and card payments don’t count as spending.
              </small>
            </label>
          )}
          <label>
            {kind === "transfer" ? "Description" : "Payee or description"}
            <input
              name="payee"
              required
              maxLength={120}
              placeholder={
                kind === "income"
                  ? "Paycheck"
                  : kind === "transfer"
                    ? "Credit card payment"
                    : "Neighborhood market"
              }
            />
          </label>
          <div className="form-grid">
            <label>
              Date
              <input
                name="date"
                type="date"
                defaultValue={today}
                max={today}
                required
              />
            </label>
            {kind === "expense" && (
              <label>
                Category
                <select aria-label="Category" name="category">
                  {categories
                    .filter((c) => c !== "Income")
                    .map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                </select>
              </label>
            )}
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button type="button" className="button secondary" onClick={close}>
              Cancel
            </button>
            <button className="button" disabled={busy}>
              {busy ? "Saving…" : "Save transaction"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
export function SampleButton() {
  const router = useRouter(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <div>
      <button
        className="button secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await post("/api/sample", {});
            router.refresh();
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : "Unable to load sample data.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <Sparkles size={16} />
        {busy ? "Loading…" : "Explore with sample data"}
      </button>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </div>
  );
}
export function InvitationForm() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [url, setUrl] = useState(""),
    [copied, setCopied] = useState(false);
  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError("");
        const email = new FormData(event.currentTarget).get("email");
        try {
          const result = await post("/api/invitations", { email });
          setUrl(result.url);
          setCopied(false);
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Unable to create invitation.",
          );
        } finally {
          setBusy(false);
        }
      }}
    >
      <label>
        Partner’s email address
        <input
          name="email"
          type="email"
          required
          placeholder="partner@example.com"
        />
      </label>
      <button className="button" disabled={busy}>
        <UserPlus size={16} />
        {busy ? "Creating…" : "Create invitation"}
      </button>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {url && (
        <div className="invitation-result">
          <label>
            Private invitation link
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          </label>
          <p className="muted">
            Share this with your partner. It expires in 48 hours and can be used
            once, with the invited email.
          </p>
          <button
            type="button"
            className="text-button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                setCopied(true);
              } catch {
                setError("Select and copy the link above.");
              }
            }}
          >
            <Copy size={15} />
            {copied ? "Copied" : "Copy invitation"}
            <ArrowUpRight size={14} />
          </button>
        </div>
      )}
    </form>
  );
}

export function ClearSample() {
  const router = useRouter(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <Modal
      title="Clear sample accounts?"
      subtitle="This removes the sample accounts and all transactions recorded in them."
      trigger={<>Clear sample accounts</>}
    >
      {(close) => (
        <>
          <p className="muted">
            You can then start fresh with your own accounts. Sample records are
            only for exploring the app.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="modal-actions">
            <button className="button secondary" onClick={close}>
              Keep exploring
            </button>
            <button
              className="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  const response = await fetch("/api/sample", {
                    method: "DELETE",
                  });
                  if (!response.ok)
                    throw new Error((await response.json()).error);
                  close();
                  router.refresh();
                } catch (err) {
                  setError(
                    err instanceof Error
                      ? err.message
                      : "Unable to clear samples.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Clearing…" : "Clear and start fresh"}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
