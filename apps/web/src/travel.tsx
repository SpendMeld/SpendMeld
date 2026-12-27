import { useEffect, useState } from "react";
import { api, Form, minor, money, type Detail } from "./core";
import { currencies, currency, factor, scale } from "./finance";

export function tripName(form: FormData) {
  const name = String(form.get("name")).trim(),
    budget = minor(String(form.get("budget")));
  if (!name || !budget) throw Error("Enter a destination and positive trip budget.");
  return `Trip · ${name} · ${(budget / factor()).toFixed(factor() === 1 ? 0 : 2)} ${currency}`;
}
export function tripLimit(name: string) {
  if (!name.startsWith("Trip · ") || !name.endsWith(` ${currency}`)) return;
  try {
    return minor(name.split(" · ").at(-1)?.split(" ")[0] ?? "") || undefined;
  } catch {
    return;
  }
}

export function TripBudget({
  root,
  limit,
  first,
  offset,
}: {
  root: string;
  limit: number;
  first: Detail;
  offset: number;
}) {
  const [result, set] = useState<number | string>();
  useEffect(() => {
    let active = true;
    async function calculate() {
      let spent = 0;
      for (let skip = 0; active; skip += 50) {
        const page = skip === offset ? first : await api<Detail>(`${root}?offset=${skip}`);
        for (const e of page.entries)
          if (e.kind === "expense" && e.state === "posted") spent += e.amount;
        if (!page.more) break;
      }
      if (active) set(spent);
    }
    set(undefined);
    calculate().catch(() => {
      if (active) set("Unable to total the trip. Refresh to retry.");
    });
    return () => {
      active = false;
    };
  }, [root, offset, first]);
  return (
    <section className="trip-budget" aria-label="Trip budget">
      {typeof result === "number" ? (
        <>
          <div className="line wrap">
            <strong>
              {money(result)} spent of {money(limit)}
            </strong>
            <b className={result > limit ? "negative" : "positive"}>
              {money(Math.abs(limit - result))} {result > limit ? "over budget" : "left"}
            </b>
          </div>
          <progress aria-label="Trip spending" max={limit} value={Math.min(result, limit)} />
          <small>All posted group expenses · repayments excluded</small>
        </>
      ) : (
        (result ?? "Calculating trip expenses…")
      )}
    </section>
  );
}

export type ConvertedBill = { title: string; category: "Travel"; amount: number };
export function Converter({ review }: { review: (bill: ConvertedBill) => void }) {
  return (
    <Form
      action="Preview split"
      submit={async (d) => {
        const from = String(d.get("from")),
          rate = String(d.get("rate")).trim();
        const original = minor(String(d.get("original")).trim(), scale(from));
        if (!/^\d{1,8}(\.\d{1,8})?$/.test(rate))
          throw Error("Enter a positive rate with up to eight decimal places.");
        // Keep the rate as a rational through conversion, rounding only the final minor unit.
        const [whole, decimal = ""] = rate.split(".");
        const denominator = BigInt(scale(from)) * 10n ** BigInt(decimal.length);
        const numerator = BigInt(original) * BigInt(whole + decimal) * BigInt(factor());
        const amount = (numerator + denominator / 2n) / denominator;
        if (amount <= 0n || amount > 99999999999n) throw Error("Check your amount and exchange rate.");
        review({
          amount: Number(amount),
          category: "Travel",
          title: `${from} ${(original / scale(from)).toFixed(scale(from) === 1 ? 0 : 2)} @ ${rate}`,
        });
      }}
    >
      <p>Enter the rate from your receipt. Review the converted amount before saving the split.</p>
      <label>
        Original currency
        <select name="from" defaultValue={currency === "USD" ? "EUR" : "USD"}>
          {currencies
            .filter((c) => c !== currency)
            .map((c) => (
              <option key={c}>{c}</option>
            ))}
        </select>
      </label>
      <label>
        Original amount
        <input name="original" inputMode="decimal" required />
      </label>
      <label>
        {currency} per foreign unit
        <input name="rate" inputMode="decimal" required />
      </label>
    </Form>
  );
}
