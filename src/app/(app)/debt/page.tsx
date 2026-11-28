import Link from "next/link";
import { Landmark } from "lucide-react";
import { getFinance } from "@/lib/data";
import { money } from "@/lib/finance";
export default async function Debt() {
  const { accounts, summary } = await getFinance();
  const debts = accounts.filter((a) => ["credit", "loan"].includes(a.type));
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">ONE STEP AT A TIME</span>
          <h1>
            A clearer path forward<span className="heading-dot">.</span>
          </h1>
          <p className="muted">Your credit cards and loans, together.</p>
        </div>
        <Link className="button secondary" href="/accounts">
          Manage accounts
        </Link>
      </div>
      <section className="debt-hero">
        <Landmark size={28} />
        <span>Total recorded debt</span>
        <strong>{money(summary.debt)}</strong>
        <p>
          Across {debts.length} credit card{debts.length !== 1 ? "s" : ""} and
          loan account{debts.length !== 1 ? "s" : ""}
        </p>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Your balances</h2>
        </div>
        {debts.length ? (
          <div className="debt-list">
            {debts.map((a) => (
              <div key={a.id}>
                <span>
                  <strong>{a.name}</strong>
                  <small>{a.institution}</small>
                </span>
                <strong>
                  {money(Math.max(0, -(summary.balances.get(a.id) ?? 0)))}
                </strong>
              </div>
            ))}
          </div>
        ) : (
          <div className="large-empty">
            <p className="muted">
              Add your credit cards or loans to see their balances here.
            </p>
          </div>
        )}
      </section>
      <p className="notice">
        Payoff plans, interest rates, and payment due dates are planned next.
        These balances reflect your recorded activity.
      </p>
    </>
  );
}
