import { getFinance } from "@/lib/data";
import { AddTransaction } from "@/components/forms";
import { TransactionList } from "@/components/transaction-list";
import Link from "next/link";
export default async function Transactions() {
  const { accounts, rows, removedRows, today } = await getFinance();
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">THE EVERYDAY DETAILS</span>
          <h1>
            Transactions<span className="heading-dot">.</span>
          </h1>
          <p className="muted">
            Every account. Every little thing. One clear view.
          </p>
        </div>
        <div className="heading-actions">
          <a
            className="button secondary"
            href="/api/transactions/export"
            download
          >
            Export CSV
          </a>
          <Link className="button secondary" href="/transactions/import">
            Import CSV
          </Link>
          <AddTransaction accounts={accounts} today={today} />
        </div>
      </div>
      {!accounts.length && (
        <p className="notice">
          Start by <Link href="/accounts">adding an account</Link>, then record
          your first transaction.
        </p>
      )}
      <section className="panel">
        <TransactionList
          rows={rows}
          removedRows={removedRows}
          today={today}
          accounts={accounts}
          searchable
        />
      </section>
      <p className="data-note">
        Transfers and card payments are excluded from income and spending.
        Manual transfers create linked entries; CSV imports record one entry per
        account. Refunds reduce spending.
      </p>
    </>
  );
}
