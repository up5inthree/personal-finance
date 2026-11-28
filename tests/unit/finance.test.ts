import { describe, expect, it } from "vitest";
import {
  householdDate,
  parseMoney,
  parseOpeningBalance,
  summarize,
} from "../../src/lib/finance";
import { transactionInput } from "../../src/lib/validation";

describe("USD amounts", () => {
  it.each([
    ["0", 0],
    ["0.01", 1],
    ["0.10", 10],
    ["12.3", 1230],
    ["999999999.99", 99999999999],
  ])("parses %s exactly", (value, result) =>
    expect(parseMoney(value as string)).toBe(result),
  );
  it.each([
    "-1",
    "1.001",
    "1e3",
    "Infinity",
    "NaN",
    "1,000",
    "",
    ".5",
    "1000000000",
  ])("rejects ambiguous or unsupported amount %s", (value) =>
    expect(() => parseMoney(value)).toThrow(),
  );
  it("adds cents without decimal rounding drift", () =>
    expect(parseMoney("0.1") + parseMoney("0.2")).toBe(30));
});
describe("financial meaning", () => {
  it("supports an overdrawn opening cash balance", () =>
    expect(parseOpeningBalance("-25.50")).toBe(-2550));
  it("rejects multiple opening balance signs", () =>
    expect(() => parseOpeningBalance("--25.50")).toThrow());
  const accounts = [
    { id: "cash", type: "checking", openingBalanceCents: 100000 },
    { id: "card", type: "credit", openingBalanceCents: -20000 },
  ];
  it("excludes opening balances from income and spending", () => {
    const result = summarize(accounts, [], "2026-11");
    expect(result).toMatchObject({
      cash: 100000,
      debt: 20000,
      netWorth: 80000,
      income: 0,
      spending: 0,
    });
  });
  it("counts a card purchase once and excludes its payment from spending", () => {
    const result = summarize(
      accounts,
      [
        {
          accountId: "card",
          amountCents: -5000,
          kind: "expense",
          date: "2026-11-01",
        },
        {
          accountId: "cash",
          amountCents: -5000,
          kind: "transfer",
          date: "2026-11-02",
        },
        {
          accountId: "card",
          amountCents: 5000,
          kind: "transfer",
          date: "2026-11-02",
        },
      ],
      "2026-11",
    );
    expect(result).toMatchObject({
      cash: 95000,
      debt: 20000,
      netWorth: 75000,
      spending: 5000,
      income: 0,
    });
  });
  it("uses all activity for balances and only the selected month for income/spending", () => {
    const result = summarize(
      accounts,
      [
        {
          accountId: "cash",
          amountCents: 20000,
          kind: "income",
          date: "2026-10-31",
        },
        {
          accountId: "cash",
          amountCents: -3000,
          kind: "expense",
          date: "2026-11-01",
        },
      ],
      "2026-11",
    );
    expect(result.cash).toBe(117000);
    expect(result.income).toBe(0);
    expect(result.spending).toBe(3000);
  });
  it("does not classify an overpaid card as negative debt", () => {
    const result = summarize(
      [{ id: "card", type: "credit", openingBalanceCents: 1000 }],
      [],
      "2026-11",
    );
    expect(result.debt).toBe(0);
    expect(result.netWorth).toBe(1000);
  });
  it("uses the household timezone at the month boundary", () => {
    const time = new Date("2026-12-01T02:00:00Z");
    expect(householdDate("America/New_York", time)).toBe("2026-11-30");
    expect(householdDate("UTC", time)).toBe("2026-12-01");
  });
});
describe("transaction validation", () => {
  const valid = {
    accountId: "550e8400-e29b-41d4-a716-446655440000",
    kind: "expense",
    amount: "5.00",
    payee: "Market",
    category: "Groceries",
    date: "2026-11-09",
  };
  it("rejects calendar rollover dates", () =>
    expect(
      transactionInput.safeParse({ ...valid, date: "2026-02-30" }).success,
    ).toBe(false));
  it("rejects zero-value transactions", () =>
    expect(transactionInput.safeParse({ ...valid, amount: "0" }).success).toBe(
      false,
    ));
  it("rejects transfers to the source account", () =>
    expect(
      transactionInput.safeParse({
        ...valid,
        kind: "transfer",
        destinationAccountId: valid.accountId,
      }).success,
    ).toBe(false));
});
