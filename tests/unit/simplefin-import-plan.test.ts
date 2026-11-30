import { describe, expect, it } from "vitest";
import {
  buildSimplefinImportRows,
  planSimplefinImport,
  type SimplefinImportEntry,
  type SimplefinLedgerEntry,
} from "../../src/lib/simplefin-import-plan";

const posted: SimplefinImportEntry = {
  providerRef: "fixture-bank-account",
  externalId: "posted-1",
  date: "2026-11-01",
  description: "SHOP 0101",
  amountCents: -1299,
};
const existing: SimplefinLedgerEntry = {
  simplefinId: null,
  date: "2026-10-29",
  amountCents: -1299,
  payee: "Corner store",
  voidedAt: new Date("2026-11-07T00:00:00Z"),
};

describe("SimpleFIN import review", () => {
  it("holds possible ledger matches by signed amount and nearby calendar dates, including removed entries", () => {
    const [row] = buildSimplefinImportRows(
      [posted],
      [
        existing,
        {
          ...existing,
          date: "2026-11-04",
          payee: "Manual entry",
          voidedAt: null,
        },
        { ...existing, date: "2026-10-28", payee: "Outside review window" },
        { ...existing, amountCents: 1299, payee: "Credit for the same amount" },
      ],
    );
    expect(row).toMatchObject({
      status: "possible_match",
      matches: [
        { date: "2026-10-29", payee: "Corner store", voided: true },
        { date: "2026-11-04", payee: "Manual entry", voided: false },
      ],
    });
    expect(() =>
      planSimplefinImport([row], [{ ref: row.ref, kind: "expense" }]),
    ).toThrow(/only unmatched/i);
  });

  it("uses the provider account and transaction ID together, preserving distinct same-amount purchases", () => {
    const rows = buildSimplefinImportRows(
      [
        posted,
        { ...posted, externalId: "posted-2" },
        { ...posted, providerRef: "other-bank-account" },
      ],
      [],
    );
    expect(new Set(rows.map((row) => row.ref)).size).toBe(3);
    expect(rows.every((row) => row.status === "ready")).toBe(true);
    const reviewedAgain = buildSimplefinImportRows(
      [posted, { ...posted, externalId: "posted-2" }],
      [
        {
          ...existing,
          simplefinId: rows[0].ref,
          date: posted.date,
          voidedAt: null,
        },
      ],
    );
    expect(reviewedAgain.map((row) => row.status)).toEqual([
      "imported",
      "ready",
    ]);
    expect(() => buildSimplefinImportRows([posted, posted], [])).toThrow(
      /repeated transaction ID/i,
    );
  });

  it("keeps a previously imported ID blocked if the bank or household later edits its details", () => {
    const [{ ref }] = buildSimplefinImportRows([posted], []);
    const [row] = buildSimplefinImportRows(
      [{ ...posted, amountCents: -1410, description: "Updated provider text" }],
      [
        {
          ...existing,
          simplefinId: ref,
          amountCents: -2000,
          date: "2026-11-22",
        },
      ],
    );
    expect(row).toMatchObject({
      ref,
      status: "imported",
      amountCents: -1410,
      matches: [{ date: "2026-11-22", payee: "Corner store", voided: true }],
    });
    expect(() =>
      planSimplefinImport([row], [{ ref, kind: "expense" }]),
    ).toThrow(/only unmatched/i);
  });

  it("requires explicit row classifications, permits refunds and signed transfers, and rejects duplicate selections", () => {
    const rows = buildSimplefinImportRows(
      [
        posted,
        { ...posted, externalId: "refund", amountCents: 1299 },
        { ...posted, externalId: "income", amountCents: 2000 },
        { ...posted, externalId: "transfer", amountCents: -5499 },
      ],
      [],
    );
    expect(
      planSimplefinImport(rows, [
        { ref: rows[0].ref, kind: "expense" },
        { ref: rows[1].ref, kind: "expense", category: "  Shopping " },
        { ref: rows[2].ref, kind: "income", category: "Ignored" },
        { ref: rows[3].ref, kind: "transfer" },
      ]).map(({ row, kind, category }) => [row.amountCents, kind, category]),
    ).toEqual([
      [-1299, "expense", "Other"],
      [1299, "expense", "Shopping"],
      [2000, "income", "Income"],
      [-5499, "transfer", "Transfer"],
    ]);
    const selection = { ref: rows[0].ref, kind: "expense" } as const;
    expect(() => planSimplefinImport(rows, [selection, selection])).toThrow(
      /review each/i,
    );
    expect(() =>
      planSimplefinImport(rows, [{ ...selection, kind: "income" }]),
    ).toThrow(/income must be/i);
    expect(() =>
      planSimplefinImport(rows, [{ ...selection, ref: "unknown" }]),
    ).toThrow(/only unmatched/i);
  });
});
