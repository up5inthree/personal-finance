import { describe, expect, it } from "vitest";
import {
  csvIdentity,
  matchCsvRows,
  normalizeCsv,
  parseCsvAmount,
  parseCsvDate,
  planCsvImport,
  readCsv,
  type CsvChoice,
  type CsvInput,
  type CsvRow,
} from "../../src/lib/csv";

const base: CsvInput = {
  accountId: "550e8400-e29b-41d4-a716-446655440000",
  filename: "bank.csv",
  csv: "Date,Description,Amount,ID,Category\n2026-11-01,Market,-25.00,001,Groceries",
  mapping: {
    date: 0,
    payee: 1,
    dateFormat: "iso",
    amountMode: "signed",
    amount: 2,
    debit: null,
    credit: null,
    positiveMeans: "in",
    sourceId: 3,
    category: 4,
  },
};
const rows = (input: CsvInput = base) => normalizeCsv(input, "2026-11-09");
const choose = (
  row: CsvRow,
  action: CsvChoice["action"] = "import",
  kind = row.kind,
): CsvChoice => ({ row: row.row, action, kind, category: row.category });

describe("CSV file parsing", () => {
  it("handles UTF-8 BOM, CRLF, quoted commas, escaped quotes, and quoted newlines", () => {
    const parsed = readCsv(
      '\uFEFFDate,Description,Amount\r\n2026-11-01,"Store, ""North""\nbranch",-1.25\r\n',
    );
    expect(parsed.headers).toEqual(["Date", "Description", "Amount"]);
    expect(parsed.records).toEqual([
      ["2026-11-01", 'Store, "North"\nbranch', "-1.25"],
    ]);
  });
  it.each([
    "Date,Payee,Amount\n2026-11-01,Store",
    'Date,Payee,Amount\n2026-11-01,"Unclosed,-5',
  ])("rejects malformed CSV", (value) =>
    expect(() => readCsv(value)).toThrow(),
  );
  it("rejects a header-only file", () =>
    expect(() => readCsv("Date,Amount")).toThrow());
  it("rejects too many rows", () =>
    expect(() =>
      readCsv("Date,Amount\n" + "2026-11-01,1\n".repeat(5001)),
    ).toThrow(/5,000/));
  it("limits UTF-8 bytes, including multibyte characters", () =>
    expect(() => readCsv("Date,Amount\n" + "é".repeat(600_000))).toThrow(
      /1 MB/,
    ));
});
describe("explicit amount and date conventions", () => {
  it.each([
    ["-$1,234.56", -123456],
    ["$-1.01", -101],
    ["($25.10)", -2510],
    ["1,234.5", 123450],
    ["+0.01", 1],
    ["$25", 2500],
    ["-0.01", -1],
  ])("parses %s to integer cents", (value, expected) =>
    expect(parseCsvAmount(value as string)).toBe(expected),
  );
  it.each([
    "1.234",
    "12,34.50",
    "EUR 1.00",
    "1e2",
    "(-1.00)",
    "--1",
    "NaN",
    "",
    "1.234,56",
  ])("rejects unsupported amount %s", (value) =>
    expect(() => parseCsvAmount(value)).toThrow(),
  );
  it("uses US month/day ordering only when selected", () => {
    expect(parseCsvDate("3/4/2026", "us")).toBe("2026-03-04");
    expect(() => parseCsvDate("3/4/2026", "iso")).toThrow();
    expect(() => parseCsvDate("3/4/26", "us")).toThrow();
  });
  it("rejects rollover dates and accepts leap days", () => {
    expect(() => parseCsvDate("2026-02-29", "iso")).toThrow();
    expect(parseCsvDate("2024-02-29", "iso")).toBe("2024-02-29");
  });
  it("reverses amount signs explicitly for card exports", () => {
    expect(
      rows({ ...base, mapping: { ...base.mapping, positiveMeans: "out" } })[0]
        .amountCents,
    ).toBe(2500);
  });
  it("supports separate debit and credit columns without guessing", () => {
    const input: CsvInput = {
      ...base,
      csv: "Date,Payee,Debit,Credit\n2026-11-01,Market,25,\n2026-11-02,Paycheck,,100\n2026-11-03,Ambiguous,10,20",
      mapping: {
        ...base.mapping,
        amountMode: "split",
        debit: 2,
        credit: 3,
        sourceId: null,
        category: null,
      },
    };
    const result = rows(input);
    expect(result.map((r) => r.amountCents)).toEqual([-2500, 10000, 0]);
    expect(result[2].status).toBe("invalid");
  });
  it("requires distinct field mappings", () =>
    expect(() =>
      rows({ ...base, mapping: { ...base.mapping, payee: 0 } }),
    ).toThrow(/different column/));
  it("flags future dates and zero values", () => {
    const result = rows({
      ...base,
      csv: "Date,Payee,Amount,ID,Category\n2026-12-01,Future,-1,a,Other\n2026-11-01,Zero,0,b,Other",
    });
    expect(result.map((r) => r.status)).toEqual(["invalid", "invalid"]);
  });
});
describe("duplicates and explicit review", () => {
  const original = rows()[0];
  const known = {
    id: "saved",
    date: original.date,
    payee: original.payee,
    amountCents: original.amountCents,
    csvSourceId: original.sourceId,
    csvFingerprint: original.identity,
  };
  it("skips a stable bank ID without overwriting user edits", () => {
    const result = matchCsvRows(rows(), [
      { ...known, payee: "My corrected merchant name" },
    ]);
    expect(result[0].status).toBe("duplicate");
    expect(() =>
      planCsvImport(
        result,
        result.map((r) => choose(r)),
      ),
    ).toThrow(/cannot be imported/);
  });
  it("blocks conflicting details for an existing source ID", () => {
    const changed = rows({
      ...base,
      csv: base.csv.replace("-25.00", "-99.00"),
    });
    expect(matchCsvRows(changed, [known])[0].status).toBe("conflict");
  });
  it("preserves two identical legitimate purchases without IDs", () => {
    const input = {
      ...base,
      mapping: { ...base.mapping, sourceId: null },
      csv: base.csv + "\n2026-11-01,Market,-25.00,002,Groceries",
    };
    const result = matchCsvRows(rows(input), []);
    expect(result.map((r) => r.status)).toEqual(["ready", "ready"]);
    expect(
      planCsvImport(
        result,
        result.map((r) => choose(r)),
      ).selected,
    ).toHaveLength(2);
  });
  it("requires a decision for similar activity without an ID", () => {
    const result = matchCsvRows(
      rows({ ...base, mapping: { ...base.mapping, sourceId: null } }),
      [{ ...known, csvSourceId: null }],
    );
    expect(result[0].status).toBe("match");
    expect(() =>
      planCsvImport(
        result,
        result.map((r) => choose(r, "review")),
      ),
    ).toThrow(/Resolve/);
    expect(
      planCsvImport(
        result,
        result.map((r) => choose(r, "skip")),
      ).selected,
    ).toHaveLength(0);
    expect(
      planCsvImport(
        result,
        result.map((r) => choose(r, "import")),
      ).selected,
    ).toHaveLength(1);
  });
  it("handles duplicate and conflicting bank IDs inside a file", () => {
    const duplicate = matchCsvRows(
      rows({
        ...base,
        csv: base.csv + "\n2026-11-01,Market,-25.00,001,Groceries",
      }),
      [],
    );
    expect(duplicate.map((r) => r.status)).toEqual(["ready", "duplicate"]);
    const conflict = matchCsvRows(
      rows({
        ...base,
        csv: base.csv + "\n2026-11-01,Market,-30.00,001,Groceries",
      }),
      [],
    );
    expect(conflict.map((r) => r.status)).toEqual(["conflict", "conflict"]);
  });
  it("requires explicit skipping of invalid rows and complete review choices", () => {
    const invalid = rows({
      ...base,
      csv: base.csv + "\n2026-02-30,Invalid,nope,002,Other",
    });
    expect(() => planCsvImport(invalid, [choose(invalid[0])])).toThrow(/every/);
    expect(() =>
      planCsvImport(
        invalid,
        invalid.map((r) => choose(r)),
      ),
    ).toThrow(/cannot be imported/);
    const plan = planCsvImport(invalid, [
      choose(invalid[0]),
      choose(invalid[1], "skip"),
    ]);
    expect(plan.selected).toHaveLength(1);
    expect(plan.skipped).toBe(1);
  });
  it("stores refunds as negative spending and transfers separately", () => {
    const incoming = {
      ...original,
      amountCents: 2500,
      identity: csvIdentity(original.date, original.payee, 2500),
    };
    const refund = planCsvImport(
      [incoming],
      [choose(incoming, "import", "refund")],
    ).selected[0];
    expect(refund.kind).toBe("expense");
    expect(refund.row.amountCents).toBe(2500);
    const transfer = planCsvImport(
      [original],
      [choose(original, "import", "transfer")],
    ).selected[0];
    expect(transfer.kind).toBe("transfer");
    expect(transfer.category).toBe("Transfer");
    expect(() =>
      planCsvImport([incoming], [choose(incoming, "import", "expense")]),
    ).toThrow(/leaving/);
  });
});
