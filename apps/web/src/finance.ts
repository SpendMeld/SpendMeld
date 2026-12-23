import type { Category, Personal } from "./core";
import { currencySchema, currencies, scale } from "../../api/src/contracts";
export { currencies, scale };
export const factor = () => scale(currency);
export const mobile = import.meta.env.MODE === "offline";
export let offline = mobile;
export let server = "";
export function connect(value: string) {
  if (!mobile) throw Error("Choose your server in the mobile app");
  if (
    import.meta.env.DEV &&
    value === location.origin &&
    ["localhost", "127.0.0.1"].includes(location.hostname)
  ) {
    server = location.origin;
    offline = false;
    return;
  }
  const url = new URL(value.includes("://") ? value : `https://${value}`);
  if (url.protocol !== "https:" || url.username || url.password || url.href !== `${url.origin}/`)
    throw Error("Enter a trusted HTTPS server without a path or credentials.");
  server = url.origin;
  offline = false;
  localStorage.setItem("server", server);
}
export let currency = currencySchema.catch("INR").parse(localStorage.getItem("currency"));
export function chooseCurrency(value: string) {
  currency = currencySchema.parse(value);
  localStorage.setItem("currency", currency);
  window.dispatchEvent(new Event("currencychange"));
}
export const unit = () => (currency === "INR" ? "₹" : currency);

export type Wallet = { id: string; name: string; kind: string; opening: number; balance: number };
export type Move = {
  id: string;
  day: string;
  amount: number;
  src: string;
  dst: string;
  sender: string;
  receiver: string;
};
export type Budget = { month: string; amount: number; category: Category };
export type Statement = { entries: Personal[]; transfers: Move[]; budgets: Budget[] };
export const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export const pad = (n: number) => String(n).padStart(2, "0");
export function monthTitle(month: string) {
  return month.length === 4 ? month : `${months[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
}
export function shiftMonth(key: string, by: number) {
  const d = new Date(Date.UTC(+key.slice(0, 4), +key.slice(5) - 1 + by, 1));
  return d.toISOString().slice(0, 7);
}
export const daysIn = (key: string) =>
  new Date(Date.UTC(+key.slice(0, 4), +key.slice(5), 0)).getUTCDate();
export function nextDue(due: string, anchor: number) {
  const month = shiftMonth(due.slice(0, 7), 1);
  return `${month}-${pad(Math.min(anchor, daysIn(month)))}`;
}
export function totals(entries: Personal[]) {
  let income = 0,
    spent = 0;
  for (const row of entries)
    if (row.kind === "income") income += row.amount;
    else if (row.kind === "expense") spent += row.amount;
  return { income, spent, net: income - spent, rate: income ? (income - spent) / income : null };
}
export function rollup(period: string, statement: Statement) {
  const buckets = new Map<string, Personal[]>();
  const monthly = period.length === 4;
  for (const e of statement.entries) {
    const k = e.day.slice(0, monthly ? 7 : 10);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k)?.push(e);
  }
  return Array.from({ length: monthly ? 12 : daysIn(period) }, (_, i) => {
    const key = `${period}-${pad(i + 1)}`;
    const rows = buckets.get(key) ?? [];
    return { key, label: monthly ? months[i] : pad(i + 1), rows, ...totals(rows) };
  });
}
export function categoryRows(s: Statement) {
  const values = new Map<Category, { spent: number; budget: number }>();
  const get = (key: Category) => {
    const v = values.get(key) ?? { spent: 0, budget: 0 };
    values.set(key, v);
    return v;
  };
  for (const b of s.budgets) get(b.category).budget += b.amount;
  for (const e of s.entries) if (e.kind === "expense") get(e.category).spent += e.amount;
  return [...values].map(([category, v]) => ({ category, ...v })).sort((a, b) => b.spent - a.spent);
}
// Decimal expressions use rational arithmetic. Round once to the currency’s smallest unit.
export function calculate(expression: string) {
  const parts = expression.replaceAll(" ", "").match(/\d+(?:\.\d{1,2})?|[+*/-]/g);
  if (
    !parts ||
    parts.join("") !== expression.replaceAll(" ", "") ||
    parts.length > 39 ||
    expression.length > 120
  )
    throw Error("Enter an amount or calculation, like 240 + 60 / 2.");
  let index = 0;
  function number() {
    const n = parts?.[index++];
    if (!n || !/^\d/.test(n)) throw Error("Check the calculation.");
    const [whole, dec = ""] = n.split(".");
    return { n: BigInt(whole + dec.padEnd(2, "0")), d: 100n };
  }
  function term() {
    const a = number();
    while (parts?.[index] === "*" || parts?.[index] === "/") {
      const times = parts[index++] === "*",
        b = number();
      a.n *= times ? b.n : b.d;
      a.d *= times ? b.d : b.n;
      if (!a.d) throw Error("Cannot divide by zero.");
    }
    return a;
  }
  const a = term();
  while (index < parts.length) {
    const op = parts[index++];
    if (op !== "+" && op !== "-") throw Error("Check the operators.");
    const b = term();
    a.n = a.n * b.d + (op === "+" ? 1n : -1n) * b.n * a.d;
    a.d *= b.d;
  }
  if (factor() === 1 && a.n % a.d) throw Error("This ledger uses whole units only.");
  const value = (a.n * BigInt(factor()) * 2n + a.d) / (2n * a.d);
  if (a.n <= 0n || value < 1n || value > 99999999999n)
    throw Error("Enter a positive amount up to 999,999,999.99.");
  return Number(value);
}
