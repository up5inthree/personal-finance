import { eq } from "drizzle-orm";
import { db } from "@/db";
import { memberships, user } from "@/db/schema";
import { getFinance } from "@/lib/data";
import { InvitationForm } from "@/components/forms";
import { BankConnections } from "@/components/bank-connections";
import { listBankConnections } from "@/lib/bank-connections";
import { bankEncryptionKey } from "@/lib/bank-crypto";
import { listBankAccountLinks } from "@/lib/simplefin-import";
export default async function Settings() {
  const current = await getFinance();
  const [connections, links] = await Promise.all([
    listBankConnections(current.household.id),
    listBankAccountLinks(current.household.id),
  ]);
  const ledgerAccounts = current.accounts
    .filter(
      (account) =>
        account.currency === "USD" &&
        account.source !== "sample" &&
        account.type !== "cash",
    )
    .map(({ id, name, institution, type }) => ({
      id,
      name,
      institution,
      type,
    }));
  let bankConfigured = false;
  try {
    bankEncryptionKey();
    bankConfigured = true;
  } catch {
    /* Server setup is explained in the UI and README. */
  }
  const members = await db
    .select({ name: user.name, email: user.email, role: memberships.role })
    .from(memberships)
    .innerJoin(user, eq(memberships.userId, user.id))
    .where(eq(memberships.householdId, current.household.id));
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">YOUR SHARED SPACE</span>
          <h1>
            Household settings<span className="heading-dot">.</span>
          </h1>
          <p className="muted">A place for both of you.</p>
        </div>
      </div>
      <div className="settings-grid">
        <section className="panel settings-panel">
          <h2>{current.household.name}</h2>
          <p className="muted">
            USD · {current.household.timezone.replaceAll("_", " ")}
          </p>
          <h3>Household members</h3>
          {members.map((m) => (
            <div className="member" key={m.email}>
              <span className="avatar">{m.name.slice(0, 1).toUpperCase()}</span>
              <div>
                <strong>{m.name}</strong>
                <small>{m.email}</small>
              </div>
              <span className="pill">
                {m.role === "owner" ? "Owner" : "Member"}
              </span>
            </div>
          ))}
          <p className="muted">
            Both members share the same accounts and financial picture.
          </p>
        </section>
        <section className="panel settings-panel">
          <h2>Better with your partner</h2>
          <p className="muted">A separate login, one shared household.</p>
          {members.length >= 2 ? (
            <p className="notice">
              You’re both here. Your household is complete.
            </p>
          ) : current.role === "owner" ? (
            <InvitationForm />
          ) : (
            <p className="muted">The household owner can invite a partner.</p>
          )}
        </section>
      </div>
      <BankConnections
        connections={connections}
        configured={bankConfigured}
        ledgerAccounts={ledgerAccounts}
        links={links}
        today={new Date().toISOString().slice(0, 10)}
      />
    </>
  );
}
