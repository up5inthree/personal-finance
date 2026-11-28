import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { importBatches } from "@/db/schema";
import { getFinance } from "@/lib/data";
import { CsvImport } from "@/components/csv-import";

export default async function ImportPage() {
  const { accounts, household, isSample } = await getFinance();
  if (isSample || !accounts.length)
    return (
      <section className="panel large-empty">
        <h1>Start with your own account.</h1>
        <p className="muted">
          {isSample
            ? "Clear sample accounts before importing personal transactions."
            : "Add an account and its starting balance before importing transactions."}
        </p>
        <Link className="button" href="/accounts">
          Manage accounts
        </Link>
      </section>
    );
  const batches = await db
    .select()
    .from(importBatches)
    .where(eq(importBatches.householdId, household.id))
    .orderBy(desc(importBatches.createdAt))
    .limit(10);
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  return (
    <>
      <CsvImport accounts={accounts.map((a) => ({ id: a.id, name: a.name }))} />
      {batches.length > 0 && (
        <section className="panel import-history">
          <div className="panel-heading">
            <div>
              <h2>Recent imports</h2>
              <p className="muted">
                Saved together with their review decisions
              </p>
            </div>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>File</th>
                  <th>Account</th>
                  <th>Added</th>
                  <th>Skipped</th>
                  <th>Imported</th>
                </tr>
              </thead>
              <tbody>
                {batches.map((b) => (
                  <tr key={b.id}>
                    <td>{b.filename}</td>
                    <td>{names.get(b.accountId)}</td>
                    <td>{b.inserted}</td>
                    <td>{b.skipped}</td>
                    <td>
                      {b.createdAt.toLocaleDateString("en-US", {
                        timeZone: household.timezone,
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
