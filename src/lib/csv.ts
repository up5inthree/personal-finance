import { parse } from "csv-parse/browser/esm/sync";
import { z } from "zod";
import { parseMoney } from "./finance";

export const MAX_CSV_BYTES = 1_048_576;
export const MAX_CSV_ROWS = 5000;
const column = z.number().int().min(0).max(47);
export const csvMappingSchema = z.object({
  date: column,
  payee: column,
  dateFormat: z.enum(["iso", "us"]),
  amountMode: z.enum(["signed", "split"]),
  amount: column.nullable(),
  debit: column.nullable(),
  credit: column.nullable(),
  positiveMeans: z.enum(["in", "out"]),
  sourceId: column.nullable(),
  category: column.nullable(),
});
export type CsvMapping = z.infer<typeof csvMappingSchema>;
export const csvInputSchema = z.object({
  accountId: z.string().uuid(),
  filename: z.string().trim().min(1).max(200),
  csv: z.string().min(1).max(MAX_CSV_BYTES),
  mapping: csvMappingSchema,
});
export type CsvInput = z.infer<typeof csvInputSchema>;
export type CsvKind = "income" | "expense" | "refund" | "transfer";
export type CsvStatus =
  "ready" | "match" | "duplicate" | "invalid" | "conflict";
export type CsvRow = {
  row: number;
  date: string;
  payee: string;
  amountCents: number;
  category: string;
  sourceId: string | null;
  identity: string;
  kind: CsvKind;
  status: CsvStatus;
  errors: string[];
  warnings: string[];
  matches: string[];
};
export type ExistingCsvTransaction = {
  id: string;
  date: string;
  payee: string;
  amountCents: number;
  csvSourceId: string | null;
  csvFingerprint: string | null;
};
export type CsvChoice = {
  row: number;
  action: "import" | "skip" | "review";
  kind: CsvKind;
  category: string;
};
export const csvChoiceSchema = z.object({
  row: z.number().int().min(1).max(MAX_CSV_ROWS),
  action: z.enum(["import", "skip", "review"]),
  kind: z.enum(["income", "expense", "refund", "transfer"]),
  category: z.string().trim().min(1).max(60),
});
export type CsvPreview = {
  rows: CsvRow[];
  digest: string;
  alreadyImported: boolean;
  batchId?: string;
};

export function readCsv(csv: string): {
  headers: string[];
  records: string[][];
} {
  if (new TextEncoder().encode(csv).byteLength > MAX_CSV_BYTES)
    throw new Error("Choose a CSV file no larger than 1 MB.");
  let matrix: string[][];
  try {
    matrix = parse(csv, {
      bom: true,
      skip_empty_lines: true,
      max_record_size: 20_000,
      trim: true,
    }) as string[][];
  } catch {
    throw new Error(
      "This CSV has malformed quotes, inconsistent columns, or a record that is too long. Export a new CSV and try again.",
    );
  }
  if (matrix.length < 2)
    throw new Error("Include a header row and at least one transaction.");
  if (matrix[0].length < 2 || matrix[0].length > 48)
    throw new Error("Use a comma-separated CSV with 2–48 columns.");
  if (matrix.length - 1 > MAX_CSV_ROWS)
    throw new Error(
      `Import up to ${MAX_CSV_ROWS.toLocaleString()} transactions at a time.`,
    );
  return {
    headers: matrix[0].map((v, i) => v.trim() || `Column ${i + 1}`),
    records: matrix.slice(1),
  };
}

export function parseCsvAmount(raw: string): number {
  let value = raw.trim();
  let negative = false;
  if (value.startsWith("(") && value.endsWith(")")) {
    negative = true;
    value = value.slice(1, -1).trim();
  }
  const matched =
    /^(?:([+-])\$?|\$([+-])?)?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)$/.exec(
      value,
    );
  if (!matched || (negative && (matched[1] || matched[2])))
    throw new Error("Use USD amounts with at most two decimal places.");
  const cents = parseMoney(matched[3].replaceAll(",", ""));
  return (negative || (matched[1] || matched[2]) === "-" ? -1 : 1) * cents;
}

export function parseCsvDate(
  raw: string,
  format: CsvMapping["dateFormat"],
): string {
  const value = raw.trim();
  let date = value;
  if (format === "us") {
    const parts = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(value);
    if (!parts) throw new Error("Use month/day/year with a four-digit year.");
    date = `${parts[3]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
    throw new Error("Use year-month-day dates, or select the US date format.");
  const timestamp = new Date(`${date}T12:00:00Z`);
  if (
    Number.isNaN(timestamp.valueOf()) ||
    timestamp.toISOString().slice(0, 10) !== date
  )
    throw new Error("This calendar date does not exist.");
  return date;
}

export function csvIdentity(
  date: string,
  payee: string,
  amountCents: number,
): string {
  return JSON.stringify([
    date,
    payee.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase(),
    amountCents,
  ]);
}

export function normalizeCsv(input: CsvInput, today: string): CsvRow[] {
  const { headers, records } = readCsv(input.csv);
  const m = input.mapping;
  const required =
    m.amountMode === "signed"
      ? [m.date, m.payee, m.amount]
      : [m.date, m.payee, m.debit, m.credit];
  const mapped = [...required, m.sourceId, m.category].filter(
    (n): n is number => n !== null,
  );
  if (
    required.some((n) => n === null) ||
    mapped.some((n) => n >= headers.length)
  )
    throw new Error("Map all required fields to columns in this file.");
  if (new Set(mapped).size !== mapped.length)
    throw new Error("Map each field to a different column.");
  return records.map((record, index) => {
    const errors: string[] = [],
      warnings: string[] = [];
    let date = "",
      amountCents = 0;
    const payee = record[m.payee].trim().replace(/\s+/g, " ");
    if (!payee || payee.length > 120)
      errors.push("Description must contain 1–120 characters.");
    try {
      date = parseCsvDate(record[m.date], m.dateFormat);
      if (date > today)
        errors.push("Future transactions cannot be imported yet.");
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Invalid date.");
    }
    try {
      if (m.amountMode === "signed")
        amountCents =
          parseCsvAmount(record[m.amount!]) *
          (m.positiveMeans === "out" ? -1 : 1);
      else {
        const debit = record[m.debit!].trim()
          ? parseCsvAmount(record[m.debit!])
          : 0;
        const credit = record[m.credit!].trim()
          ? parseCsvAmount(record[m.credit!])
          : 0;
        if (debit < 0 || credit < 0 || (debit !== 0 && credit !== 0))
          throw new Error(
            "Use non-negative debit/credit columns with only one nonzero value per row.",
          );
        amountCents = credit - debit;
      }
      if (amountCents === 0)
        errors.push("Zero-value transactions cannot be imported.");
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Invalid amount.");
    }
    const sourceId =
      m.sourceId === null ? null : record[m.sourceId].trim() || null;
    if (sourceId && sourceId.length > 200)
      errors.push("Transaction ID is too long (maximum 200 characters).");
    const category =
      (m.category === null ? "Other" : record[m.category].trim()) || "Other";
    if (category.length > 60)
      errors.push("Category is too long (maximum 60 characters).");
    if (/\b(transfer|payment|autopay|thank you)\b/i.test(payee))
      warnings.push("Check whether this is a transfer or credit card payment.");
    return {
      row: index + 1,
      date,
      payee,
      amountCents,
      category,
      sourceId,
      identity: csvIdentity(date, payee, amountCents),
      kind: amountCents > 0 ? "income" : "expense",
      status: errors.length ? "invalid" : "ready",
      errors,
      warnings,
      matches: [],
    };
  });
}

export function matchCsvRows(
  rows: CsvRow[],
  existing: ExistingCsvTransaction[],
): CsvRow[] {
  const byId = new Map(
    existing.filter((v) => v.csvSourceId).map((v) => [v.csvSourceId!, v]),
  );
  const byIdentity = new Map<string, string[]>();
  for (const row of existing) {
    const identity =
      row.csvFingerprint || csvIdentity(row.date, row.payee, row.amountCents);
    byIdentity.set(identity, [...(byIdentity.get(identity) ?? []), row.id]);
  }
  const fileIds = new Map<string, CsvRow[]>();
  const output = rows.map((row) => ({
    ...row,
    errors: [...row.errors],
    warnings: [...row.warnings],
    matches: [] as string[],
  }));
  for (const row of output) {
    if (row.status === "invalid") continue;
    if (row.sourceId) {
      const sameFile = fileIds.get(row.sourceId) ?? [];
      fileIds.set(row.sourceId, [...sameFile, row]);
      const known = byId.get(row.sourceId);
      if (known) {
        row.matches = [known.id];
        if (
          (known.csvFingerprint ||
            csvIdentity(known.date, known.payee, known.amountCents)) ===
          row.identity
        )
          row.status = "duplicate";
        else {
          row.status = "conflict";
          row.errors.push(
            "This bank transaction ID already exists with different source details. Skip it or correct the file; existing records will be preserved.",
          );
        }
        continue;
      }
    }
    const matches = byIdentity.get(row.identity);
    if (matches?.length) {
      row.status = "match";
      row.matches = [...matches].sort();
      row.warnings.push(
        "A similar transaction already exists. Choose skip or explicitly import another purchase.",
      );
    }
  }
  for (const group of fileIds.values()) {
    if (group.length <= 1) continue;
    if (new Set(group.map((r) => r.identity)).size > 1) {
      for (const row of group) {
        row.status = "conflict";
        row.errors.push(
          "The same transaction ID has different details within this file.",
        );
      }
    } else {
      for (const row of group.slice(1)) {
        row.status = "duplicate";
        row.warnings.push(
          "The same bank transaction ID appears earlier in this file.",
        );
      }
    }
  }
  return output;
}

export function planCsvImport(rows: CsvRow[], choices: CsvChoice[]) {
  if (
    rows.length !== choices.length ||
    new Set(choices.map((c) => c.row)).size !== rows.length
  )
    throw new Error("Review every data row before saving.");
  const byRow = new Map(choices.map((c) => [c.row, c]));
  const selected: {
    row: CsvRow;
    kind: "income" | "expense" | "transfer";
    category: string;
  }[] = [];
  for (const row of rows) {
    const choice = byRow.get(row.row);
    if (!choice || choice.action === "review")
      throw new Error("Resolve all rows marked for review before saving.");
    if (choice.action === "skip") continue;
    if (["invalid", "conflict", "duplicate"].includes(row.status))
      throw new Error(
        `Data row ${row.row} cannot be imported. Skip it or fix the file.`,
      );
    if (
      (choice.kind === "income" || choice.kind === "refund") &&
      row.amountCents <= 0
    )
      throw new Error(
        `Data row ${row.row}: income and refunds must be money coming into the account.`,
      );
    if (choice.kind === "expense" && row.amountCents >= 0)
      throw new Error(
        `Data row ${row.row}: expenses must be money leaving the account.`,
      );
    selected.push({
      row,
      kind: choice.kind === "refund" ? "expense" : choice.kind,
      category:
        choice.kind === "income"
          ? "Income"
          : choice.kind === "transfer"
            ? "Transfer"
            : choice.category.trim(),
    });
  }
  return { selected, skipped: rows.length - selected.length };
}
