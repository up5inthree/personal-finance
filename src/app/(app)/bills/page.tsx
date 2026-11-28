import { CalendarDays } from "lucide-react";
import Link from "next/link";
export default function Bills() {
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">FEWER SURPRISES</span>
          <h1>
            A little ahead of things<span className="heading-dot">.</span>
          </h1>
          <p className="muted">
            Make the next paycheck feel less like a guessing game.
          </p>
        </div>
      </div>
      <section className="panel coming-soon">
        <span className="feature-icon">
          <CalendarDays size={32} />
        </span>
        <span className="pill">Coming next</span>
        <h2>A home for your recurring bills.</h2>
        <p>
          Due dates, subscriptions, autopay tracking, and upcoming payments will
          live here. For now, record payments as transactions so your balances
          stay up to date.
        </p>
        <Link className="button" href="/transactions">
          See transactions
        </Link>
      </section>
    </>
  );
}
