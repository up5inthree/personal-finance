"use client";
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, House, LockKeyhole } from "lucide-react";

const subscribeHash = (callback: () => void) => {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
};
const readHash = () => window.location.hash.slice(1);
export function AuthForm({ mode }: { mode: "login" | "setup" | "join" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const inviteToken = useSyncExternalStore(subscribeHash, readHash, () => "");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      if (mode !== "login") {
        const response = await fetch(
          mode === "setup" ? "/api/setup" : "/api/join",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...values,
              ...(mode === "join" ? { token: inviteToken } : {}),
            }),
          },
        );
        const result = await response.json();
        if (!response.ok)
          throw new Error(result.error || "Unable to create your account.");
      }
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: values.email,
          password: values.password,
        }),
      });
      if (response.status === 429) {
        const seconds = Number(response.headers.get("X-Retry-After")) || 10;
        throw new Error(
          `Too many sign-in attempts. Try again in ${seconds} seconds.`,
        );
      }
      if (!response.ok)
        throw new Error(
          mode === "login"
            ? "Check your email and password, then try again."
            : "Your account is created. Please sign in to continue.",
        );
      router.push("/");
      router.refresh();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Unable to connect. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-page">
      <section className="auth-story">
        <Link href="/login" className="brand">
          <span className="brand-mark">
            <House size={22} />
          </span>
          Together<span className="brand-dot">.</span>
        </Link>
        <div>
          <span className="eyebrow">
            A LITTLE CLARITY. A LOT MORE POSSIBILITY.
          </span>
          <h1>
            Your money.
            <br />
            Your life.
            <br />
            <span>In balance.</span>
          </h1>
          <p>
            One shared picture of your finances.
            <br />
            More room for the things that matter.
          </p>
        </div>
        <span className="auth-footnote">
          <LockKeyhole size={15} /> Your household. Your own space.
        </span>
      </section>
      <section className="auth-panel">
        <div className="auth-card">
          <span className="eyebrow">LET’S GET SETTLED</span>
          <h2>
            {mode === "setup"
              ? "Make yourself at home."
              : mode === "join"
                ? "Better, together."
                : "Welcome home."}
          </h2>
          <p className="muted">
            {mode === "setup"
              ? "Create your private household and first account."
              : mode === "join"
                ? "Accept your invitation with the email it was sent to."
                : "Sign in to see how your household is doing."}
          </p>
          <form onSubmit={submit}>
            {mode !== "login" && (
              <label>
                Your name
                <input
                  name="name"
                  autoComplete="name"
                  required
                  maxLength={80}
                />
              </label>
            )}
            {mode === "setup" && (
              <>
                <label>
                  Household name
                  <input
                    name="householdName"
                    placeholder="Our household"
                    required
                    maxLength={80}
                  />
                </label>
                <label>
                  Timezone
                  <select
                    aria-label="Timezone"
                    name="timezone"
                    defaultValue="America/New_York"
                  >
                    <option value="America/New_York">Eastern time</option>
                    <option value="America/Chicago">Central time</option>
                    <option value="America/Denver">Mountain time</option>
                    <option value="America/Phoenix">Arizona time</option>
                    <option value="America/Los_Angeles">Pacific time</option>
                    <option value="America/Anchorage">Alaska time</option>
                    <option value="Pacific/Honolulu">Hawaii time</option>
                  </select>
                </label>
              </>
            )}
            <label>
              Email address
              <input
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
              />
            </label>
            <label>
              Password
              <input
                aria-label="Password"
                name="password"
                type="password"
                autoComplete={
                  mode === "login" ? "current-password" : "new-password"
                }
                minLength={mode === "login" ? 1 : 12}
                maxLength={128}
                required
              />
              {mode !== "login" && (
                <small>At least 12 characters. A passphrase works well.</small>
              )}
            </label>
            {mode === "setup" && (
              <label>
                Private setup token
                <input
                  aria-label="Private setup token"
                  name="token"
                  type="password"
                  autoComplete="off"
                  required
                />
                <small>
                  From your server’s private configuration. Used only for the
                  first account.
                </small>
              </label>
            )}
            {mode === "join" && !inviteToken && (
              <p className="form-error">
                Open the full invitation link your partner shared with you.
              </p>
            )}
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <button
              className="button full"
              disabled={busy || (mode === "join" && !inviteToken)}
            >
              {busy
                ? "One moment…"
                : mode === "login"
                  ? "Sign in"
                  : mode === "setup"
                    ? "Create household"
                    : "Join household"}
              <ArrowRight size={17} />
            </button>
          </form>
          <p className="auth-switch">
            {mode === "login" ? (
              <>
                First time here?{" "}
                <Link href="/setup">Set up your household</Link>
              </>
            ) : (
              <>
                Already have an account? <Link href="/login">Sign in</Link>
              </>
            )}
          </p>
        </div>
      </section>
    </main>
  );
}
