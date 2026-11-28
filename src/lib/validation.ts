import { z } from "zod";
import { parseMoney, parseOpeningBalance } from "./finance";

export const personInput = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(80),
  email: z.email("Enter a valid email address.").trim().toLowerCase().max(254),
  password: z
    .string()
    .min(12, "Use at least 12 characters for your password.")
    .max(128),
});
export const amountInput = z.string().refine((value) => {
  try {
    parseMoney(value);
    return true;
  } catch {
    return false;
  }
}, "Enter a USD amount with up to two decimal places.");
export const accountInput = z.object({
  name: z.string().trim().min(1, "Enter an account name.").max(80),
  institution: z.string().trim().max(80).default("Manual account"),
  type: z.enum(["checking", "savings", "credit", "loan", "cash"]),
  ownership: z.enum(["joint", "mine", "partner"]),
  currency: z.literal("USD").default("USD"),
  openingBalance: z.string().refine((value) => {
    try {
      parseOpeningBalance(value);
      return true;
    } catch {
      return false;
    }
  }, "Enter a valid USD balance with up to two decimal places."),
});
export const categories = [
  "Groceries",
  "Dining",
  "Transport",
  "Home",
  "Health",
  "Shopping",
  "Income",
  "Other",
] as const;
export const transactionInput = z
  .object({
    accountId: z.string().uuid(),
    destinationAccountId: z.string().uuid().optional(),
    payee: z.string().trim().min(1, "Enter a payee or description.").max(120),
    category: z.enum(categories),
    kind: z.enum(["income", "expense", "transfer"]),
    amount: amountInput.refine((v) => {
      try {
        return parseMoney(v) > 0;
      } catch {
        return false;
      }
    }, "Enter an amount greater than zero."),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a valid date.")
      .refine((v) => {
        const d = new Date(v + "T12:00:00Z");
        return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === v;
      }, "Choose a real calendar date."),
  })
  .superRefine((value, ctx) => {
    if (
      value.kind === "transfer" &&
      (!value.destinationAccountId ||
        value.destinationAccountId === value.accountId)
    )
      ctx.addIssue({
        code: "custom",
        message: "Choose a different destination account.",
        path: ["destinationAccountId"],
      });
  });
