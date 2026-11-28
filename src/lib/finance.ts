export type LedgerRow = {
  accountId: string;
  amountCents: number;
  kind: "income" | "expense" | "transfer";
  date: string;
};
export type FinancialAccount = {
  id: string;
  type: string;
  openingBalanceCents: number;
};

export function parseMoney(value: string): number {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value))
    throw new Error("Enter a USD amount with up to two decimal places.");
  const [whole, fraction = ""] = value.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
export function money(cents: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}
export function parseOpeningBalance(value: string): number {
  return value.startsWith("-")
    ? -parseMoney(value.slice(1))
    : parseMoney(value);
}
export function householdDate(timezone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const value = (type: string) => parts.find((p) => p.type === type)!.value;
  return `${value("year")}-${value("month")}-${value("day")}`;
}
export function summarize(
  accounts: FinancialAccount[],
  rows: LedgerRow[],
  month: string,
) {
  const balances = new Map(accounts.map((a) => [a.id, a.openingBalanceCents]));
  let income = 0,
    spending = 0;
  for (const row of rows) {
    balances.set(
      row.accountId,
      (balances.get(row.accountId) ?? 0) + row.amountCents,
    );
    if (!row.date.startsWith(month)) continue;
    if (row.kind === "income") income += row.amountCents;
    if (row.kind === "expense") spending -= row.amountCents;
  }
  const cash = accounts
    .filter((a) => !["credit", "loan"].includes(a.type))
    .reduce((sum, a) => sum + (balances.get(a.id) ?? 0), 0);
  const debt = accounts
    .filter((a) => ["credit", "loan"].includes(a.type))
    .reduce((sum, a) => sum + Math.max(0, -(balances.get(a.id) ?? 0)), 0);
  const netWorth = [...balances.values()].reduce((sum, n) => sum + n, 0);
  return { balances, cash, debt, netWorth, income, spending };
}
