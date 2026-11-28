import { Landmark, Wallet, ArrowUpRight } from "lucide-react";
import { AddAccount, ClearSample } from "@/components/forms";
import { getFinance } from "@/lib/data";
import { money } from "@/lib/finance";
import Link from "next/link";
export default async function Accounts() {
  const { accounts, summary, isSample, role } = await getFinance();
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR MONEY, IN ONE PLACE</span>
          <h1>
            Accounts<span className="heading-dot">.</span>
          </h1>
          <p className="muted">
            Keep your cash and credit in the same picture.
          </p>
        </div>
        {isSample ? (
          role === "owner" ? (
            <ClearSample />
          ) : (
            <span className="pill">Sample accounts</span>
          )
        ) : (
          <AddAccount />
        )}
      </div>
      <div className="account-card-grid">
        {accounts.map((account) => (
          <section className="panel full-account" key={account.id}>
            <div className="metric-top">
              <span className={`account-icon ${account.type}`}>
                <Landmark size={21} />
              </span>
              <span className="pill">
                {account.source === "sample" ? "Sample" : "Manual"}
              </span>
            </div>
            <h2>{account.name}</h2>
            <p className="muted">
              {account.institution} ·{" "}
              {account.type === "credit"
                ? "Credit card"
                : account.type.charAt(0).toUpperCase() + account.type.slice(1)}
            </p>
            <strong className="account-balance">
              {money(summary.balances.get(account.id) ?? 0)}
            </strong>
            <span className="account-ownership">
              {account.ownership === "joint"
                ? "Joint account"
                : account.ownership === "mine"
                  ? "Primary member’s account"
                  : "Partner’s account"}{" "}
              · USD
            </span>
            <Link className="text-button" href="/transactions">
              View transactions
              <ArrowUpRight size={15} />
            </Link>
          </section>
        ))}
      </div>
      {!accounts.length && (
        <section className="panel large-empty">
          <Wallet size={34} />
          <h2>A home for every account.</h2>
          <p className="muted">
            Add checking, savings, credit cards, loans, or cash.
            <br />
            Your opening balance won’t count as income.
          </p>
        </section>
      )}
      <p className="data-note">
        Balances include opening balances and all recorded activity. Negative
        credit or loan balances represent money owed.
      </p>
    </>
  );
}
