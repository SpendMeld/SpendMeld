import { currency } from "./finance";
import { useState } from "react";
import { FileSpreadsheet, FileText, Download } from "lucide-react";
import { money } from "./core";
import { categoryRows, monthTitle, totals, type Statement } from "./finance";
import { Mark } from "./logo";
import { download } from "./reportData";
export function Reports({ period, data, name }: { period: string; data: Statement; name: string }) {
  const [busy, set] = useState(""),
    [message, say] = useState("");
  const total = totals(data.entries);
  const categories = categoryRows(data);
  const budget = categories.reduce((n, c) => n + c.budget, 0);
  async function save(type: "pdf" | "xlsx" | "csv") {
    if (busy) return;
    set(type);
    say("");
    try {
      await download({ period, data, name, created: new Date().toISOString() }, type);
      say(`File prepared for ${monthTitle(period)}.`);
    } catch (err) {
      say(`Export failed. ${(err as Error).message}`);
    } finally {
      set("");
    }
  }
  return (
    <div className="report-grid">
      <section className="card document">
        <div className="line wrap">
          <div className="brand">
            <Mark />
            SpendMeld
          </div>
          <small>{currency} · PRIVATE</small>
        </div>
        <h2>{monthTitle(period)}</h2>
        <p>
          Prepared for {name} · {data.entries.length} transactions
        </p>
        <div className="row">
          <span>Income</span>
          <b>{money(total.income)}</b>
        </div>
        <div className="row">
          <span>Expenses</span>
          <b>{money(total.spent)}</b>
        </div>
        <div className="row">
          <span>Net savings</span>
          <b className={total.net < 0 ? "negative" : "positive"}>{money(total.net)}</b>
        </div>
        <div className="row">
          <span>Budgeted</span>
          <b>{budget ? money(budget) : "Unset"}</b>
        </div>
        <div className="row">
          <span>Internal transfers</span>
          <b>{money(data.transfers.reduce((n, m) => n + m.amount, 0))}</b>
        </div>
        <small>
          Only your share of a group bill counts as spending. Repayments and transfers are excluded.
        </small>
      </section>
      <section className="card export-panel">
        <h3>Download a report</h3>
        <p>Exports include private financial information. Save them somewhere secure.</p>
        {(["xlsx", "pdf", "csv"] as const).map((type, i) => {
          const Icon = [FileSpreadsheet, FileText, Download][i];
          return (
            <button key={type} type="button" disabled={!!busy} onClick={() => save(type)}>
              <i>
                <Icon />
              </i>
              <span>
                <b>{["Excel workbook", "PDF statement", "CSV transactions"][i]}</b>
                <small>
                  {busy === type
                    ? "Preparing…"
                    : [
                        "Six sheets with formulas and filters",
                        "Branded summary and full ledger",
                        "Transaction rows for other apps",
                      ][i]}
                </small>
              </span>
              <Download />
            </button>
          );
        })}
        <p role="status">{message}</p>
      </section>
    </div>
  );
}
