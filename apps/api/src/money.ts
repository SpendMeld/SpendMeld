import { z } from "zod";
z.config({ jitless: true });
export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const id = z.uuid().transform((s) => s.toLowerCase());
export const amount = z.int().min(1).max(99999999999);
export const label = z
  .string()
  .trim()
  .min(1)
  .max(90)
  .refine((s) => !Array.from(s).some((c) => c.charCodeAt(0) < 32));
export const category = z.enum([
  "Food",
  "Housing",
  "Transport",
  "Shopping",
  "Health",
  "Travel",
  "Bills",
  "Entertainment",
  "Education",
  "Salary",
  "Investments",
  "Gifts",
  "Insurance",
  "Pets",
  "Other",
]);
export const methods = ["equal", "exact", "percent", "shares", "adjustment"] as const;
export const splitSchema = z.strictObject({
  method: z.enum(methods),
  parts: z
    .array(z.strictObject({ uid: id, value: z.int().min(0).max(99999999999) }))
    .min(1)
    .max(100),
});
export function split(total: number, data: z.infer<typeof splitSchema>) {
  const { method, parts } = data;
  if (new Set(parts.map((p) => p.uid)).size !== parts.length)
    throw new Problem(400, "Repeated participant");
  if (method === "adjustment") {
    const rest = total - parts.reduce((n, p) => n + p.value, 0);
    if (rest < 0) throw new Problem(400, "Extras exceed the bill");
    const sorted = [...parts].sort((a, b) => a.uid.localeCompare(b.uid));
    return sorted.map((p, i) => ({
      uid: p.uid,
      amount: p.value + Math.floor(rest / parts.length) + (i < rest % parts.length ? 1 : 0),
    }));
  }
  const weights = parts.map((p) => BigInt(method === "equal" ? 1 : p.value));
  const sum = weights.reduce((a, b) => a + b, 0n);
  if (method === "exact" && sum !== BigInt(total))
    throw new Problem(400, "Amounts must add up to the bill");
  if (method === "percent" && sum !== 10000n) throw new Problem(400, "Percentages must total 100%");
  if (!sum) throw new Problem(400, "Choose at least one positive share");
  const rows = parts.map(({ uid }, i) => {
    const product = BigInt(total) * (weights[i] ?? 0n);
    return { uid, amount: Number(product / sum), remainder: product % sum };
  });
  // Largest remainder, with stable tie-breaking independent of input order.
  rows.sort((a, b) => Number(b.remainder - a.remainder) || a.uid.localeCompare(b.uid));
  let left = total - rows.reduce((n, r) => n + r.amount, 0);
  return rows.map(({ uid, amount }) => ({ uid, amount: amount + (left-- > 0 ? 1 : 0) }));
}
export type Balance = { uid: string; net: number };
export function simplify(rows: Balance[]) {
  const debt = rows
    .filter((r) => r.net < 0)
    .map((r) => ({ ...r }))
    .sort((a, b) => a.net - b.net);
  const credit = rows
    .filter((r) => r.net > 0)
    .map((r) => ({ ...r }))
    .sort((a, b) => b.net - a.net);
  const transfers = [];
  for (const a of debt)
    for (const b of credit) {
      const amount = Math.min(-a.net, b.net);
      if (amount > 0) {
        transfers.push({ from: a.uid, to: b.uid, amount });
        a.net += amount;
        b.net -= amount;
      }
    }
  return transfers;
}
