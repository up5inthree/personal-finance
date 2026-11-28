"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  House,
  LayoutDashboard,
  ArrowLeftRight,
  ChartPie,
  CalendarDays,
  Landmark,
  Settings,
  LogOut,
  ChevronDown,
  Wallet,
  PanelLeftClose,
} from "lucide-react";
import { useState } from "react";

const nav = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/budget", label: "Budget", icon: ChartPie },
  { href: "/bills", label: "Bills", icon: CalendarDays },
  { href: "/debt", label: "Debt", icon: Landmark },
];
export function Shell({
  name,
  household,
  sample,
  children,
}: {
  name: string;
  household: string;
  sample: boolean;
  children: React.ReactNode;
}) {
  const path = usePathname(),
    router = useRouter();
  const [open, setOpen] = useState(false),
    [error, setError] = useState("");
  async function signOut() {
    try {
      const res = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!res.ok) throw new Error();
      router.push("/login");
      router.refresh();
    } catch {
      setError("Unable to sign out. Try again.");
    }
  }
  return (
    <div className="app-shell">
      <button
        className="mobile-menu icon-button"
        aria-label="Toggle navigation"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <PanelLeftClose size={21} />
      </button>
      {open && (
        <button
          className="sidebar-overlay"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className={`sidebar ${open ? "open" : ""}`}>
        <Link href="/" className="brand">
          <span className="brand-mark">
            <House size={21} />
          </span>
          Together<span className="brand-dot">.</span>
        </Link>
        <div className="household-switch">
          <div className="household-icon">
            <House size={17} />
          </div>
          <div>
            <strong>{household}</strong>
            <span>Personal workspace</span>
          </div>
          <ChevronDown size={14} />
        </div>
        <span className="nav-caption">YOUR FINANCES</span>
        <nav aria-label="Main navigation">
          {nav.map(({ href, label, icon: Icon }) => (
            <Link
              onClick={() => setOpen(false)}
              className={
                path === href || (href !== "/" && path.startsWith(href + "/"))
                  ? "nav-link active"
                  : "nav-link"
              }
              href={href}
              key={href}
              aria-current={
                path === href || (href !== "/" && path.startsWith(href + "/"))
                  ? "page"
                  : undefined
              }
            >
              <Icon size={19} />
              {label}
              {(path === href ||
                (href !== "/" && path.startsWith(href + "/"))) && (
                <span className="active-dot" />
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-note">
            <span className="status-dot" />A little more peace of mind.
            <p>Build good money habits, together.</p>
          </div>
          <Link
            className={`nav-link ${path === "/accounts" ? "active" : ""}`}
            href="/accounts"
            onClick={() => setOpen(false)}
          >
            <Wallet size={19} />
            Accounts
          </Link>
          <Link
            className={`nav-link ${path === "/settings" ? "active" : ""}`}
            href="/settings"
            onClick={() => setOpen(false)}
          >
            <Settings size={19} />
            Settings
          </Link>
          <button className="nav-link sign-out" onClick={signOut}>
            <LogOut size={18} />
            Sign out
          </button>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <div className="profile">
            <span className="avatar">{name.slice(0, 1).toUpperCase()}</span>
            <div>
              <strong>{name}</strong>
              <small>Household member</small>
            </div>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div>
            <span className="muted">Your workspace</span>
            <span className="breadcrumb-divider">/</span>
            <strong>
              {[
                ...nav,
                { href: "/accounts", label: "Accounts" },
                { href: "/settings", label: "Settings" },
              ].find(
                (n) =>
                  n.href === path ||
                  (n.href !== "/" && path.startsWith(n.href + "/")),
              )?.label ?? "Overview"}
            </strong>
          </div>
          <div className="topbar-right">
            {sample && <span className="pill sample-pill">Sample data</span>}
            <span className="privacy-label">
              <span className="status-dot" />
              Private household
            </span>
            <span className="avatar small">
              {name.slice(0, 1).toUpperCase()}
            </span>
          </div>
        </header>
        <main className="content">{children}</main>
        <footer className="app-footer">
          A clearer picture. A little more breathing room.
          <span>Together · Household finances</span>
        </footer>
      </div>
    </div>
  );
}
