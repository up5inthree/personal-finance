import { describe, expect, it } from "vitest";
import {
  editTransactionInput,
  planTransactionEdit,
} from "../../src/lib/transaction-edit";
import { transactionsCsv } from "../../src/lib/transaction-export";
import { readCsv } from "../../src/lib/csv";

const input = {
  revision: 0,
  payee: "Market",
  date: "2026-11-09",
  amount: "50.00",
  kind: "expense" as const,
  category: "Groceries",
  notes: "",
  splits: [] as { category: string; amount: string }[],
};
describe("transaction corrections", () => {
  it("requires exact cent totals for split categories", () => {
    expect(
      editTransactionInput.safeParse({
        ...input,
        splits: [
          { category: "Groceries", amount: "30.00" },
          { category: "Home", amount: "19.99" },
        ],
      }).success,
    ).toBe(false);
    const parsed = editTransactionInput.parse({
      ...input,
      splits: [
        { category: "Groceries", amount: "30.00" },
        { category: "Home", amount: "20.00" },
      ],
    });
    const result = planTransactionEdit(
      { kind: "expense", amountCents: -5000, transferId: null },
      parsed,
    );
    expect(result.amountCents).toBe(-5000);
    expect(result.splits.map((s) => s.amountCents)).toEqual([-3000, -2000]);
    expect(result.category).toBe("Split");
  });
  it("splits refunds as positive amounts that reduce spending", () => {
    const parsed = editTransactionInput.parse({
      ...input,
      kind: "refund",
      splits: [
        { category: "Groceries", amount: "30.00" },
        { category: "Home", amount: "20.00" },
      ],
    });
    const result = planTransactionEdit(
      { kind: "expense", amountCents: 5000, transferId: null },
      parsed,
    );
    expect(result.kind).toBe("expense");
    expect(result.splits.map((s) => s.amountCents)).toEqual([3000, 2000]);
  });
  it("does not allow splits on transfers or income", () => {
    for (const kind of ["transfer", "income"])
      expect(
        editTransactionInput.safeParse({
          ...input,
          kind,
          splits: [
            { category: "A", amount: "25.00" },
            { category: "B", amount: "25.00" },
          ],
        }).success,
      ).toBe(false);
  });
  it("rejects a lone split, bad dates, and unsupported precision", () => {
    expect(
      editTransactionInput.safeParse({
        ...input,
        splits: [{ category: "A", amount: "50" }],
      }).success,
    ).toBe(false);
    expect(
      editTransactionInput.safeParse({ ...input, date: "2026-02-30" }).success,
    ).toBe(false);
    expect(
      editTransactionInput.safeParse({ ...input, amount: "1.001" }).success,
    ).toBe(false);
  });
  it("preserves the direction of a linked transfer and rejects reclassification", () => {
    const transfer = {
      kind: "transfer",
      amountCents: -5000,
      transferId: "linked",
    };
    expect(
      planTransactionEdit(transfer, {
        ...input,
        amount: "60.00",
        kind: "transfer",
      }).amountCents,
    ).toBe(-6000);
    expect(
      planTransactionEdit(
        { ...transfer, amountCents: 5000 },
        { ...input, amount: "60.00", kind: "transfer" },
      ).amountCents,
    ).toBe(6000);
    expect(() => planTransactionEdit(transfer, input)).toThrow(
      /must stay a transfer/,
    );
  });
});
describe("CSV transaction export", () => {
  it("preserves numeric signs and quotes text safely for spreadsheets", () => {
    const csv = transactionsCsv(
      [
        {
          id: "id",
          accountId: "account",
          date: "2026-11-09",
          payee: '=HYPERLINK("bad")',
          kind: "expense",
          amountCents: -2500,
          category: "Other",
          notes: "Line one\nLine two",
          splits: [],
        },
      ],
      [{ id: "account", name: "Checking" }],
    );
    const { headers, records } = readCsv(csv);
    expect(headers).toContain("Split details");
    expect(records[0][3]).toBe("-25.00");
    expect(records[0][2]).toBe('\'=HYPERLINK("bad")');
    expect(records[0][6]).toBe("Line one\nLine two");
  });
});
