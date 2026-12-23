// Isomorphic validation used by both Express and the device-only ledger.
import { z } from "zod";
import { amount, id, label, category, splitSchema } from "./money.js";
export const day = z.iso.date().refine((s) => s >= "1900-01-01" && s <= "2200-12-31");
export const period = z.string().regex(/^(?:19\d\d|20\d\d|21\d\d|2200)(?:-(?:0[1-9]|1[0-2]))?$/);
const text = (size: number) =>
  z
    .string()
    .trim()
    .max(size)
    .refine((s) => ![...s].some((c) => c.charCodeAt(0) < 32))
    .default("");
export const walletInput = z.strictObject({
  name: label.max(40),
  kind: z.enum(["Bank", "Cash", "Savings", "Card", "Other"]),
  opening: z.int().min(-99999999999).max(99999999999),
});
export const transferInput = z
  .strictObject({ requestId: id, src: id, dst: id, day, amount })
  .refine((t) => t.src !== t.dst);
export const entryInput = z
  .strictObject({
    requestId: id,
    title: label,
    day,
    category,
    amount,
    kind: z.enum(["expense", "income"]),
    monthly: z.boolean().optional(),
    group: id.optional(),
    split: splitSchema.optional(),
    contributions: z
      .array(z.strictObject({ uid: id, amount }))
      .min(2)
      .max(100)
      .optional(),
    wallet: id.optional(),
    tags: text(100),
    note: text(240),
    subcategory: text(40),
  })
  .refine(
    (d) =>
      (!d.contributions ||
        (!!d.group &&
          d.contributions.reduce((n, c) => n + c.amount, 0) === d.amount &&
          new Set(d.contributions.map((c) => c.uid)).size === d.contributions.length)) &&
      Boolean(d.group) === Boolean(d.split) &&
      (!d.group ||
        (d.kind === "expense" && !d.monthly && !d.wallet && !d.note && !d.tags && !d.subcategory)),
  );
// Values are integers in the selected ISO currency’s minor unit.
export const scale = (code: string) => (["JPY", "VND", "KRW"].includes(code) ? 1 : 100);
export const currencies = [
  "INR",
  "USD",
  "EUR",
  "GBP",
  "JPY",
  "KRW",
  "VND",
  "TWD",
  "AED",
  "CAD",
  "AUD",
  "NZD",
  "SGD",
  "CNY",
  "HKD",
  "CHF",
  "SAR",
  "QAR",
  "THB",
  "MYR",
  "PHP",
  "IDR",
  "PKR",
  "NPR",
  "LKR",
  "BDT",
  "SEK",
  "DKK",
  "NOK",
  "ZAR",
  "MXN",
  "BRL",
  "TRY",
  "PLN",
  "ILS",
  "EGP",
] as const;
export const currencySchema = z.enum(currencies);
