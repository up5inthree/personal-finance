import { createHash } from "node:crypto";

export type SimplefinImportEntry = {
  providerRef: string;
  externalId: string;
  date: string;
  description: string;
  amountCents: number;
};

export type SimplefinLedgerEntry = {
  simplefinId: string | null;
  date: string;
  amountCents: number;
  payee: string;
  voidedAt: Date | null;
};

type PossibleMatch = { date: string; payee: string; voided: boolean };

export type SimplefinImportRow = {
  ref: string;
  date: string;
  description: string;
  amountCents: number;
  status: "ready" | "possible_match" | "imported";
  matches: PossibleMatch[];
};

export type SimplefinImportChoice = {
  ref: string;
  kind: "income" | "expense" | "transfer";
  category?: string;
};

const DAY_MS = 86_400_000;
const MATCH_WINDOW_DAYS = 3;
const matchKey = (day: number, amount: number) => `${day}:${amount}`;

function describeMatch(entry: SimplefinLedgerEntry): PossibleMatch {
  return {
    date: entry.date,
    payee: entry.payee,
    voided: entry.voidedAt !== null,
  };
}

export function buildSimplefinImportRows(
  feed: readonly SimplefinImportEntry[],
  existing: readonly SimplefinLedgerEntry[],
): SimplefinImportRow[] {
  const byProviderId = new Map<string, SimplefinLedgerEntry>();
  const byDateAndAmount = new Map<string, PossibleMatch[]>();
  for (const entry of existing) {
    if (entry.simplefinId) {
      byProviderId.set(entry.simplefinId, entry);
      continue;
    }
    const key = matchKey(Date.parse(entry.date), entry.amountCents);
    const match = describeMatch(entry);
    const found = byDateAndAmount.get(key);
    if (found) found.push(match);
    else byDateAndAmount.set(key, [match]);
  }
  for (const matches of byDateAndAmount.values()) {
    matches.sort(
      (a, b) =>
        a.payee.localeCompare(b.payee) || Number(a.voided) - Number(b.voided),
    );
  }

  const seen = new Set<string>();
  return feed.map(
    ({ providerRef, externalId, date, description, amountCents }) => {
      const ref = createHash("sha256")
        .update(JSON.stringify([providerRef, externalId]))
        .digest("hex");
      if (seen.has(ref))
        throw new Error("SimpleFIN returned a repeated transaction ID.");
      seen.add(ref);

      const imported = byProviderId.get(ref);
      if (imported) {
        return {
          ref,
          date,
          description,
          amountCents,
          status: "imported",
          matches: [describeMatch(imported)],
        };
      }

      // Allow for posting and settlement date differences without guessing based on payee text.
      const day = Date.parse(date);
      const matches: PossibleMatch[] = [];
      for (
        let offset = -MATCH_WINDOW_DAYS;
        offset <= MATCH_WINDOW_DAYS;
        offset++
      ) {
        const found = byDateAndAmount.get(
          matchKey(day + offset * DAY_MS, amountCents),
        );
        if (found) matches.push(...found);
      }
      return {
        ref,
        date,
        description,
        amountCents,
        status: matches.length ? "possible_match" : "ready",
        matches,
      };
    },
  );
}

export function planSimplefinImport(
  rows: readonly SimplefinImportRow[],
  choices: readonly SimplefinImportChoice[],
) {
  if (new Set(choices.map((choice) => choice.ref)).size !== choices.length)
    throw new Error("Review each transaction only once.");

  const byRef = new Map(rows.map((row) => [row.ref, row]));
  return choices.map(({ ref, kind, category }) => {
    const row = byRef.get(ref);
    if (row?.status !== "ready")
      throw new Error(
        "Only unmatched transactions from this preview can be saved.",
      );
    if (!Number.isSafeInteger(row.amountCents) || row.amountCents === 0)
      throw new Error("A transaction must have a valid nonzero amount.");
    if (kind === "income" && row.amountCents < 0)
      throw new Error("Income must be money coming into the account.");
    const selectedCategory =
      kind === "income"
        ? "Income"
        : kind === "transfer"
          ? "Transfer"
          : category?.trim() || "Other";
    if (selectedCategory.length > 60)
      throw new Error("Enter a category of 60 characters or fewer.");
    return { row, kind, category: selectedCategory };
  });
}
