import { ChartPie } from "lucide-react";
import Link from "next/link";
export default function Budget() {
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">MAKE ROOM FOR WHAT MATTERS</span>
          <h1>
            A plan for your money<span className="heading-dot">.</span>
          </h1>
          <p className="muted">Give every dollar a little direction.</p>
        </div>
      </div>
      <section className="panel coming-soon">
        <span className="feature-icon">
          <ChartPie size={32} />
        </span>
        <span className="pill">Coming next</span>
        <h2>Your budget starts with the everyday.</h2>
        <p>
          Category budgets, monthly balances, and money set aside for future
          plans are on the way. Start recording transactions now to build a
          picture of your spending.
        </p>
        <Link className="button" href="/transactions">
          See transactions
        </Link>
      </section>
    </>
  );
}
