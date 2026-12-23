import { indigo, mint, ribbon } from "./brand";
import { scale, currency, totals, rollup, categoryRows, monthTitle, type Statement } from "./finance";
import { saveFile } from "./native";
export type Report = {
  currency: string;
  period: string;
  name: string;
  data: Statement;
  created: string;
};
export type Cell = string | number | { formula: string; value: number };
export type Section = { title: string; labels: string[]; widths: number[]; rows: Cell[][] };

export const generated = (r: Report) => `${r.created.slice(0, 16).replace("T", " ")} UTC`;
export function sections(r: Report): Section[] {
  const { currency } = r;
  const decimal = (v: number) => v / scale(currency);
  const { entries, transfers } = r.data;
  const { income, spent, net } = totals(entries);
  const rows = rollup(r.period, r.data);
  const end = Math.max(6, entries.length + 5);
  const sum = (kind: string, value: number) => ({
    formula: `SUMIF(Transactions!B6:B${end},"${kind}",Transactions!G6:G${end})`,
    value: decimal(value),
  });
  const summary: Section = {
    title: "Summary",
    labels: ["Measure", "Value", "Basis"],
    widths: [25, 24, 63],
    rows: [
      ["Income", sum("income", income), `All posted income in ${currency}`],
      ["Expenses", sum("expense", spent), "Personal expenses plus your share of group bills"],
      ["Net savings", { formula: "B6-B7", value: decimal(net) }, "Income less expenses"],
      [
        "Transfers",
        decimal(transfers.reduce((n, t) => n + t.amount, 0)),
        "Internal movements, excluded from income and expenses",
      ],
      ["Transactions", String(entries.length), "Excludes transfers, voids and repayments"],
      ["Period", monthTitle(r.period), `Calendar period in ${currency}`],
      ["Prepared for", r.name, "Private financial statement"],
      ["Generated", generated(r), "SpendMeld 0.4"],
    ],
  };
  const timeline: Section = {
    title: r.period.length === 4 ? "Monthly" : "Daily",
    labels: ["Period", "Income", "Expenses", "Net savings", "Count"],
    widths: [20, 22, 22, 22, 15],
    rows: rows.map((b, i) => [
      b.key,
      decimal(b.income),
      decimal(b.spent),
      { formula: `B${6 + i}-C${6 + i}`, value: decimal(b.net) },
      String(b.rows.length),
    ]),
  };
  const cats: Section = {
    title: "Categories",
    labels: ["Category", "Expense", "Budget", "Remaining"],
    widths: [26, 24, 24, 26],
    rows: categoryRows(r.data).map((c, i) => [
      c.category,
      decimal(c.spent),
      c.budget ? decimal(c.budget) : "Unset",
      c.budget ? { formula: `C${6 + i}-B${6 + i}`, value: decimal(c.budget - c.spent) } : "—",
    ]),
  };
  const items: Section = {
    title: "Transactions",
    labels: [
      "Date",
      "Type",
      "Description",
      "Category",
      "Subcategory",
      "Account or group",
      `Amount (${currency})`,
      "Tags",
      "Notes",
      "Reference",
    ],
    widths: [16, 15, 38, 22, 24, 30, 21, 29, 50, 41],
    rows: entries.map((e) => [
      e.day,
      e.kind,
      e.title,
      e.category,
      e.subcategory,
      e.circle ? `Group • ${e.circle}` : (e.account ?? "Unassigned"),
      decimal(e.amount),
      e.tags,
      e.note,
      e.id,
    ]),
  };
  const moves: Section = {
    title: "Transfers",
    labels: ["Date", "From", "To", `Amount (${currency})`, "Reference"],
    widths: [16, 26, 26, 21, 40],
    rows: transfers.map((t) => [t.day, t.sender, t.receiver, decimal(t.amount), t.id]),
  };
  const limits: Section = {
    title: "Limits",
    labels: ["Month", "Category", "Budget"],
    widths: [18, 24, 22],
    rows: r.data.budgets.map((b) => [b.month, b.category, decimal(b.amount)]),
  };
  return [summary, timeline, cats, items, moves, limits];
}
export function logo() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 160;
  const c = canvas.getContext("2d");
  if (!c) throw Error("Canvas unavailable");
  c.scale(canvas.width / 1000, canvas.height / 1000);
  c.fillStyle = indigo;
  c.fillRect(0, 0, 1000, 1000);
  const receipt = new Path2D(ribbon);
  c.fillStyle = "white";
  c.fill(receipt);
  c.transform(-1, 0, 0, -1, 1000, 1000);
  c.fillStyle = mint;
  c.fill(receipt);
  return Uint8Array.from(atob(canvas.toDataURL().split(",")[1]), (c) => c.charCodeAt(0));
}
export async function download(input: Omit<Report, "currency">, ext: "xlsx" | "pdf" | "csv") {
  const r = { ...input, currency };
  const filename = `SpendMeld-${r.period}-${currency}.${ext}`;
  if (ext === "pdf") return saveFile(await (await import("./pdf")).pdf(r), filename, "application/pdf");
  if (ext === "xlsx")
    return saveFile(
      (await import("./xlsx")).workbook(r),
      filename,
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
  const ledger = sections(r)[3];
  const escapeCsv = (s: string) => `"${/^[\s=+@-]/.test(s) ? "'" : ""}${s.replaceAll('"', '""')}"`;
  const csv = [ledger.labels, ...ledger.rows]
    .map((row) =>
      row
        .map((c) =>
          typeof c === "number" ? c.toFixed(scale(r.currency) === 1 ? 0 : 2) : escapeCsv(String(c)),
        )
        .join(","),
    )
    .join("\r\n");
  return saveFile(new TextEncoder().encode(`\uFEFF${csv}`), filename, "text/csv");
}
