import { z } from "zod";
import { parseMoney } from "./finance";

export const editableCategory = z
  .string()
  .trim()
  .min(1, "Enter a category.")
  .max(60)
  .refine((v) => !v.includes("\0"), "Remove unsupported characters.");
const dollars = z.string().refine((v) => {
  try {
    return parseMoney(v) > 0;
  } catch {
    return false;
  }
}, "Enter a positive USD amount with at most two decimal places.");
export const revisionInput = z.object({ revision: z.number().int().min(0) });
export const editTransactionInput = revisionInput
  .extend({
    payee: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .refine((v) => !v.includes("\0")),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .refine((v) => {
        const d = new Date(v + "T12:00:00Z");
        return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === v;
      }, "Choose a real calendar date."),
    amount: dollars,
    kind: z.enum(["income", "expense", "refund", "transfer"]),
    category: editableCategory,
    notes: z
      .string()
      .max(2000)
      .refine((v) => !v.includes("\0")),
    splits: z
      .array(z.object({ category: editableCategory, amount: dollars }))
      .max(20),
  })
  .superRefine((value, ctx) => {
    if (value.splits.length === 1)
      ctx.addIssue({
        code: "custom",
        path: ["splits"],
        message:
          "Use at least two categories for a split, or remove the split.",
      });
    if (value.splits.length && ["income", "transfer"].includes(value.kind))
      ctx.addIssue({
        code: "custom",
        path: ["splits"],
        message: "Only expenses and refunds can be split.",
      });
    try {
      if (
        value.splits.length &&
        value.splits.reduce((sum, s) => sum + parseMoney(s.amount), 0) !==
          parseMoney(value.amount)
      )
        ctx.addIssue({
          code: "custom",
          path: ["splits"],
          message:
            "Split amounts must add up exactly to the transaction amount.",
        });
    } catch {
      /* Individual amount validators provide the error. */
    }
  });
export type EditTransactionInput = z.infer<typeof editTransactionInput>;
export type TransactionView = {
  id: string;
  accountId: string;
  date: string;
  payee: string;
  category: string;
  kind: "income" | "expense" | "transfer";
  amountCents: number;
  transferId: string | null;
  revision: number;
  notes: string;
  voidedAt: Date | string | null;
  splits: { category: string; amountCents: number }[];
};
export function planTransactionEdit(
  original: { kind: string; amountCents: number; transferId: string | null },
  input: EditTransactionInput,
) {
  if (original.transferId && input.kind !== "transfer")
    throw new Error(
      "A linked transfer must stay a transfer. Remove both entries and recreate it to change its type.",
    );
  const unsigned = parseMoney(input.amount);
  const direction =
    input.kind === "transfer"
      ? original.amountCents < 0
        ? -1
        : 1
      : input.kind === "expense"
        ? -1
        : 1;
  return {
    kind: input.kind === "refund" ? ("expense" as const) : input.kind,
    amountCents: direction * unsigned,
    category:
      input.kind === "income"
        ? "Income"
        : input.kind === "transfer"
          ? "Transfer"
          : input.splits.length
            ? "Split"
            : input.category,
    splits: input.splits.map((s) => ({
      category: s.category,
      amountCents: direction * parseMoney(s.amount),
    })),
  };
}
