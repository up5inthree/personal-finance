import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRight,
  CalendarDays,
  Landmark,
  Wallet,
  ChartNoAxesCombined,
  Plus,
} from "lucide-react";
import { getFinance } from "@/lib/data";
import { money } from "@/lib/finance";
import { AddAccount, AddTransaction, SampleButton } from "@/components/forms";
import { TransactionList } from "@/components/transaction-list";

const palette = [
  "#318c78",
  "#84b7a3",
  "#cfba92",
  "#a5b4d0",
  "#b89dbc",
  "#d5a594",
  "#b9c6b0",
  "#8d9b91",
];
export default async function Overview() {
  const data = await getFinance();
  const { accounts, rows, today, summary, user } = data;
  const monthName = new Date(today + "T12:00:00Z").toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const categoryTotals = new Map<string, number>();
  for (const row of rows.filter(
    (r) =>
      r.kind === "expense" &&
      r.amountCents < 0 &&
      r.date.startsWith(today.slice(0, 7)),
  )) {
    for (const split of row.splits.length ? row.splits : [row])
      categoryTotals.set(
        split.category,
        (categoryTotals.get(split.category) ?? 0) - split.amountCents,
      );
  }
  const groups = [...categoryTotals.entries()].sort((a, b) => b[1] - a[1]);
  const grossSpending = groups.reduce((sum, [, value]) => sum + value, 0);
  const refunds = grossSpending - summary.spending;
  let position = 0;
  const gradient = groups
    .map(([, value], index) => {
      const start = position;
      position += (value / (grossSpending || 1)) * 100;
      return `${palette[index % palette.length]} ${start}% ${position}%`;
    })
    .join(", ");
  const cards = [
    {
      label: "Cash available",
      value: summary.cash,
      icon: Wallet,
      note: "Across checking, savings & cash",
      className: "cash-card",
    },
    {
      label: "Income this month",
      value: summary.income,
      icon: ArrowDownLeft,
      note: "Money earned, before spending",
      className: "",
    },
    {
      label: "Spent this month",
      value: summary.spending,
      icon: ArrowUpRight,
      note: "After refunds; excludes transfers",
      className: "",
    },
    {
      label: "Total debt",
      value: summary.debt,
      icon: Landmark,
      note: "Credit cards & loans",
      className: "",
    },
  ];
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR HOUSEHOLD AT A GLANCE</span>
          <h1>
            Looking good, {user.name.split(" ")[0]}
            <span className="heading-dot">.</span>
          </h1>
          <p className="muted">
            A clearer picture of where you are, and what’s next.
          </p>
        </div>
        <div className="heading-actions">
          <span className="month-chip">
            <CalendarDays size={16} />
            {monthName}
          </span>
          <AddTransaction accounts={accounts} today={today} />
        </div>
      </div>
      {!accounts.length && (
        <section className="welcome-panel">
          <div>
            <span className="eyebrow">YOUR FRESH START</span>
            <h2>Let’s put the picture together.</h2>
            <p>
              Add an account and a few transactions to see your household in one
              place. Or take a look around with clearly labeled sample data.
            </p>
            <div className="inline-actions">
              <AddAccount />
              {data.role === "owner" && <SampleButton />}
            </div>
          </div>
          <div className="welcome-art" aria-hidden="true">
            <HouseIllustration />
          </div>
        </section>
      )}
      <div className="metric-grid">
        {cards.map(({ label, value, icon: Icon, note, className }) => (
          <section className={`metric-card ${className}`} key={label}>
            <div className="metric-top">
              <span>{label}</span>
              <Icon size={18} />
            </div>
            <strong className="metric-value">{money(value)}</strong>
            <span className="metric-note">{note}</span>
          </section>
        ))}
      </div>
      <div className="overview-grid">
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Purchases by category</h2>
              <p className="muted">This month, before refunds</p>
            </div>
            <span className="pill">{monthName.split(" ")[0]}</span>
          </div>
          <div className="spending-content">
            <div
              className="donut"
              role="img"
              aria-label={`Purchases before refunds ${money(grossSpending)}. Category breakdown follows.`}
              style={{
                background: groups.length
                  ? `conic-gradient(${gradient})`
                  : "#edf1ee",
              }}
            >
              <div>
                <span>Purchases</span>
                <strong>{money(grossSpending)}</strong>
              </div>
            </div>
            <div className="spending-legend">
              {groups.length ? (
                groups.map(([category, amount], i) => (
                  <div key={category}>
                    <span>
                      <i style={{ background: palette[i % palette.length] }} />
                      {category}
                    </span>
                    <strong>{money(amount)}</strong>
                  </div>
                ))
              ) : (
                <p className="muted">
                  Your categories will appear here as you add expenses.
                </p>
              )}
            </div>
          </div>
          <div className="panel-footnote">
            Refunds: {money(refunds)} · Net spending: {money(summary.spending)}
          </div>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <h2>Money in, money out</h2>
              <p className="muted">
                A little perspective for {monthName.split(" ")[0]}
              </p>
            </div>
            <ChartNoAxesCombined size={20} className="muted" />
          </div>
          <div className="cashflow">
            <div className="flow-label">
              <span>
                <i className="legend-dot green" />
                Income
              </span>
              <strong>{money(summary.income)}</strong>
            </div>
            <div className="flow-track">
              <div
                className="flow-bar income-bar"
                style={{
                  width: `${(summary.income / Math.max(summary.income, summary.spending, 1)) * 100}%`,
                }}
              />
            </div>
            <div className="flow-label">
              <span>
                <i className="legend-dot sand" />
                Net spending
              </span>
              <strong>{money(summary.spending)}</strong>
            </div>
            <div className="flow-track">
              <div
                className="flow-bar spending-bar"
                style={{
                  width: `${(Math.max(0, summary.spending) / Math.max(summary.income, summary.spending, 1)) * 100}%`,
                }}
              />
            </div>
            <div className="flow-result">
              <span>Income minus spending</span>
              <strong
                className={
                  summary.income - summary.spending >= 0 ? "positive" : ""
                }
              >
                {money(summary.income - summary.spending)}
              </strong>
            </div>
          </div>
          <div className="panel-footnote">
            Based on recorded transactions. Opening balances aren’t income.
          </div>
        </section>
      </div>
      <div className="overview-bottom">
        <section className="panel recent-panel">
          <div className="panel-heading">
            <div>
              <h2>Recent transactions</h2>
              <p className="muted">The latest little pieces of your day</p>
            </div>
            <Link href="/transactions" className="text-button">
              View all
              <ArrowRight size={15} />
            </Link>
          </div>
          <TransactionList
            rows={rows.slice(0, 5)}
            today={today}
            accounts={accounts}
          />
        </section>
        <section className="panel account-panel">
          <div className="panel-heading">
            <div>
              <h2>Your accounts</h2>
              <p className="muted">All in one place</p>
            </div>
            <Link
              href="/accounts"
              className="icon-button"
              aria-label="Manage accounts"
            >
              <Plus size={19} />
            </Link>
          </div>
          <div className="account-mini-list">
            {accounts.slice(0, 4).map((a) => (
              <div className="account-mini" key={a.id}>
                <span className={`account-icon ${a.type}`}>
                  <Landmark size={18} />
                </span>
                <div>
                  <strong>{a.name}</strong>
                  <small>{a.institution}</small>
                </div>
                <strong>{money(summary.balances.get(a.id) ?? 0)}</strong>
              </div>
            ))}
            {!accounts.length && (
              <p className="muted">Your accounts will appear here.</p>
            )}
          </div>
          <div className="account-total">
            <span>Net account balance</span>
            <strong>{money(summary.netWorth)}</strong>
          </div>
          <Link href="/accounts" className="text-button account-link">
            See accounts
            <ArrowRight size={15} />
          </Link>
        </section>
      </div>
      <p className="data-note">
        <span className="status-dot" />
        {data.isSample
          ? "Includes synthetic sample data. No banks are connected."
          : "Manual account data · Bank sync is not connected."}{" "}
        Cash balances aren’t a safe-to-spend estimate.
      </p>
    </>
  );
}
function HouseIllustration() {
  return (
    <>
      <div className="art-circle" />
      <div className="art-card">
        <span>Room for what matters</span>
        <span className="art-line" />
        <span className="art-line short" />
        <div className="art-bars">
          <i />
          <i />
          <i />
          <i />
          <i />
        </div>
      </div>
      <span className="art-check">✓</span>
    </>
  );
}
