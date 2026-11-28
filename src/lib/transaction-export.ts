function cell(value: string, text = true) {
  const safe = text && /^[\s]*[=+\-@]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}
export function transactionsCsv(
  rows: {
    id: string;
    date: string;
    payee: string;
    kind: string;
    category: string;
    notes: string;
    accountId: string;
    amountCents: number;
    splits: { category: string; amountCents: number }[];
  }[],
  accounts: { id: string; name: string }[],
) {
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const headers = [
    "Transaction ID",
    "Date",
    "Description",
    "Amount",
    "Type",
    "Category",
    "Notes",
    "Account",
    "Split details",
  ];
  return (
    [
      headers.map((v) => cell(v)).join(","),
      ...rows.map((row) =>
        [
          cell(row.id),
          cell(row.date),
          cell(row.payee),
          cell((row.amountCents / 100).toFixed(2), false),
          cell(
            row.kind === "expense" && row.amountCents > 0 ? "refund" : row.kind,
          ),
          cell(row.category),
          cell(row.notes),
          cell(names.get(row.accountId) ?? ""),
          cell(row.splits.length ? JSON.stringify(row.splits) : ""),
        ].join(","),
      ),
    ].join("\r\n") + "\r\n"
  );
}
