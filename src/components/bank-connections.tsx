"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, RefreshCw, Unplug } from "lucide-react";
import { post } from "./forms";
import { money } from "@/lib/finance";
import type { BankConnectionView } from "@/lib/bank-connections";
import type { SimplefinActivityPreview } from "@/lib/simplefin";
import {
  BankImport,
  type BankImportLedgerAccount,
  type BankImportLink,
} from "./bank-import";

export function BankConnections({
  connections,
  configured,
  ledgerAccounts,
  links,
  today,
}: {
  connections: BankConnectionView[];
  configured: boolean;
  ledgerAccounts: BankImportLedgerAccount[];
  links: BankImportLink[];
  today: string;
}) {
  const router = useRouter(),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [disconnecting, setDisconnecting] = useState("");
  const [preview, setPreview] = useState<{
    connectionId: string;
    activity: SimplefinActivityPreview;
  } | null>(null);
  async function check(
    connection: BankConnectionView,
    includeActivity: boolean,
  ) {
    setBusy(connection.id);
    setError("");
    setPreview(null);
    try {
      const suffix = includeActivity ? "?activity=1" : "";
      const result: BankConnectionView & {
        activity?: SimplefinActivityPreview;
      } = await post(
        `/api/bank-connections/${connection.id}/check${suffix}`,
        {},
      );
      if (result.activity)
        setPreview({ connectionId: connection.id, activity: result.activity });
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to check.");
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="panel bank-settings">
      <div className="panel-heading">
        <div>
          <h2>Connect your banks</h2>
          <p className="muted">SimpleFIN Bridge · Read-only access</p>
        </div>
        <Link2 size={21} />
      </div>
      <div className="bank-body">
        <p className="muted">
          Connect in SimpleFIN, then paste its setup token here. Your bank login
          stays with SimpleFIN.
        </p>
        <a
          className="text-button"
          href="https://bridge.simplefin.org/simplefin/create"
          target="_blank"
          rel="noreferrer"
        >
          Create a SimpleFIN setup token ↗
        </a>
        {!configured ? (
          <p className="notice">
            An administrator needs to finish bank-connection setup on the server
            before you can connect.
          </p>
        ) : (
          <form
            className="bank-connect-form"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              setBusy("connect");
              setError("");
              try {
                await post(
                  "/api/bank-connections",
                  Object.fromEntries(new FormData(form)),
                );
                router.refresh();
              } catch (err) {
                setError(
                  err instanceof Error ? err.message : "Unable to connect.",
                );
                router.refresh();
              } finally {
                form.reset();
                setBusy("");
              }
            }}
          >
            <fieldset disabled={!!busy}>
              <div className="form-grid">
                <label>
                  Connection name
                  <input
                    name="label"
                    aria-label="Connection name"
                    placeholder="Our banks"
                    required
                    maxLength={60}
                  />
                </label>
                <label>
                  SimpleFIN setup token
                  <input
                    name="token"
                    aria-label="SimpleFIN setup token"
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    required
                    maxLength={6000}
                  />
                </label>
              </div>
              <button className="button">
                <Link2 size={16} />
                {busy === "connect" ? "Connecting…" : "Connect SimpleFIN"}
              </button>
            </fieldset>
          </form>
        )}
        <p className="notice">
          Preview balances and recent posted activity before linking bank
          accounts to your ledger. The preview leaves your dashboard totals and
          saved transactions unchanged.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {connections.map((connection) => (
          <article className="bank-connection" key={connection.id}>
            <div className="bank-card-heading">
              <div>
                <h3>{connection.label}</h3>
                <span className="muted">
                  {connection.status.replaceAll("_", " ")}
                </span>
              </div>
              <span className="pill">
                {connection.accounts.length} accounts
              </span>
            </div>
            {connection.message && (
              <p className="form-error">{connection.message}</p>
            )}
            {connection.providerErrors.map((message, i) => (
              <p className="notice" key={i}>
                {message}
              </p>
            ))}
            {connection.accounts.length > 0 && (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Institution</th>
                      <th className="amount-cell">Provider balance</th>
                      <th>Balance date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {connection.accounts.map((a, i) => (
                      <tr key={i}>
                        <td>{a.name}</td>
                        <td>{a.institution}</td>
                        <td className="amount-cell">
                          {a.balanceCents === null
                            ? "Unsupported currency"
                            : money(a.balanceCents)}
                        </td>
                        <td>
                          {a.balanceAsOf
                            ? new Date(a.balanceAsOf).toLocaleDateString()
                            : "Not provided"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="bank-card-actions">
              {connection.lastCheckedAt && (
                <span className="muted">
                  Last checked{" "}
                  {new Date(connection.lastCheckedAt).toLocaleString()}
                </span>
              )}
              {connection.hasCredentials && (
                <>
                  <button
                    className="button secondary"
                    disabled={!!busy}
                    onClick={() => check(connection, false)}
                  >
                    <RefreshCw size={15} />
                    Check account preview
                  </button>
                  <button
                    className="button secondary"
                    disabled={!!busy}
                    onClick={() => check(connection, true)}
                  >
                    Preview recent activity
                  </button>
                </>
              )}
              {connection.status !== "disconnected" && (
                <button
                  className="text-button"
                  disabled={!!busy}
                  onClick={() => setDisconnecting(connection.id)}
                >
                  <Unplug size={15} />
                  Disconnect
                </button>
              )}
            </div>
            {connection.hasCredentials && (
              <p className="muted bank-help">
                Each connection can be checked once per hour. Provider balance
                dates may be older than the last check.
              </p>
            )}
            {connection.hasCredentials &&
              preview?.connectionId === connection.id && (
                <ActivityPreview
                  activity={preview.activity}
                  partial={connection.providerErrors.length > 0}
                />
              )}
            {configured && connection.hasCredentials && (
              <BankImport
                connectionId={connection.id}
                providerAccounts={connection.accounts.flatMap((account) =>
                  account.ref ? [{ ...account, ref: account.ref }] : [],
                )}
                ledgerAccounts={ledgerAccounts}
                links={links}
                today={today}
                disabled={!!busy || disconnecting === connection.id}
                onBusyChange={(active) =>
                  setBusy(active ? `import:${connection.id}` : "")
                }
                onSaved={() => router.refresh()}
              />
            )}
            {disconnecting === connection.id && (
              <div className="notice">
                <p>
                  Disconnect this app’s access? Saved transactions stay in your
                  ledger. Also revoke the token in SimpleFIN Bridge to end
                  access at the provider.
                </p>
                <div className="inline-actions">
                  <button
                    className="button secondary"
                    onClick={() => setDisconnecting("")}
                    disabled={!!busy}
                  >
                    Keep connection
                  </button>
                  <button
                    className="button"
                    disabled={!!busy}
                    onClick={async () => {
                      setBusy(connection.id);
                      setError("");
                      try {
                        const response = await fetch(
                          `/api/bank-connections/${connection.id}`,
                          { method: "DELETE" },
                        );
                        if (!response.ok)
                          throw new Error((await response.json()).error);
                        setDisconnecting("");
                        router.refresh();
                      } catch (err) {
                        setError(
                          err instanceof Error
                            ? err.message
                            : "Unable to disconnect.",
                        );
                      } finally {
                        setBusy("");
                      }
                    }}
                  >
                    Confirm disconnect
                  </button>
                </div>
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}

function ActivityPreview({
  activity,
  partial,
}: {
  activity: SimplefinActivityPreview;
  partial: boolean;
}) {
  return (
    <section className="bank-activity" aria-label="Recent bank activity">
      <h4>Recent posted activity</h4>
      <p className="muted" role="status">
        {activity.from} to {activity.through} · {activity.received} USD
        transactions
        {partial && " · Some accounts could not be checked"}
        {activity.received > activity.rows.length &&
          ` · Showing latest ${activity.rows.length}`}
      </p>
      {activity.rows.length > 0 && (
        <div className="table-scroll">
          <table aria-label="Posted transactions from SimpleFIN">
            <thead>
              <tr>
                <th>Posted date</th>
                <th>Description</th>
                <th>Account</th>
                <th className="amount-cell">Amount</th>
              </tr>
            </thead>
            <tbody>
              {activity.rows.map((row, index) => (
                <tr key={index}>
                  <td>{row.date}</td>
                  <td>{row.description}</td>
                  <td>
                    {row.account}
                    <small className="muted"> · {row.institution}</small>
                  </td>
                  <td className="amount-cell">{money(row.amountCents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
