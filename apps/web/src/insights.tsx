import { useState } from "react";
import {
  ArrowUpRight,
  ArrowDownLeft,
  Wallet,
  ChevronRight,
  CalendarDays,
  Plus,
  TrendingUp,
} from "lucide-react";
import { money, icons, today, type Personal } from "./core";
import {
  factor,
  currency,
  totals,
  categoryRows,
  monthTitle,
  months,
  rollup,
  type Statement,
} from "./finance";

const colors = [
  "#5b4ce1",
  "#18aa90",
  "#f1a345",
  "#e67391",
  "#5387ea",
  "#9678ca",
  "#d07046",
  "#468181",
  "#ac5a89",
  "#779942",
  "#9f73eb",
  "#3879a3",
  "#b5934e",
  "#766d60",
  "#6a7d97",
];
const compact = (value: number) =>
  new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value / factor());
export function Metrics({ data }: { data: Statement }) {
  const t = totals(data.entries);
  return (
    <div className="grid stats">
      <section className="card hero">
        <svg className="waves" viewBox="0 0 420 160" preserveAspectRatio="none" aria-hidden="true">
          {Array.from({ length: 24 }, (_, i) => (
            <path
              key={String(i * 3)}
              d={`M ${85 + i * 7} 190 C 300 ${110 + i * 2} 275 ${10 + i * 4} 460 ${20 + i * 4}`}
              stroke="white"
              strokeOpacity=".21"
              fill="none"
            />
          ))}
        </svg>
        <span>
          <Wallet />
          Net savings
        </span>
        <strong>{money(t.net)}</strong>
        <small>
          {t.rate === null ? "Income less expenses" : `${(100 * t.rate).toFixed(1)}% of income`}
        </small>
      </section>
      <section className="card">
        <span>
          <ArrowDownLeft />
          Income
        </span>
        <strong>{money(t.income)}</strong>
        <small>{data.entries.filter((e) => e.kind === "income").length} deposits</small>
      </section>
      <section className="card">
        <span>
          <ArrowUpRight />
          Expenses
        </span>
        <strong>{money(t.spent)}</strong>
        <small>{data.entries.filter((e) => e.kind === "expense").length} expenses</small>
      </section>
    </div>
  );
}
export function Charts({ data, period }: { data: Statement; period: string }) {
  const [hover, set] = useState<number | null>(null);
  const cats = categoryRows(data).filter((r) => r.spent);
  const { spent } = totals(data.entries);
  const rows = rollup(period, data);
  let running = 0;
  const values = rows.map((r) => {
    running += r.net;
    return running;
  });
  const low = Math.min(0, ...values),
    high = Math.max(0, ...values),
    range = high - low || 1;
  const x = (i: number) => 10 + (480 * i) / (rows.length - 1);
  const y = (n: number) => 16 + ((high - n) * 126) / range;
  const line = values.map((n, i) => [x(i), y(n)].join(",")).join(" L ");
  const idx = hover !== null && hover < rows.length ? hover : rows.length - 1;
  let start = 0;
  return (
    <div className="charts">
      <section className="card trajectory">
        <div className="line wrap">
          <h3>Running savings</h3>
          <small>
            <TrendingUp /> {period.length === 4 ? "By month" : "By day"}
          </small>
        </div>
        <div className="value-caption">
          <b>{money(values[idx])}</b>{" "}
          <small>{period.length === 4 ? rows[idx].label : rows[idx].key}</small>
        </div>
        <div
          className="curve"
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            set(
              Math.max(
                0,
                Math.min(
                  rows.length - 1,
                  Math.round(((e.clientX - r.left) / r.width) * (rows.length - 1)),
                ),
              ),
            );
          }}
          onPointerLeave={() => set(null)}
        >
          <svg
            viewBox="0 0 510 160"
            preserveAspectRatio="none"
            role="img"
            aria-label="Running income less spending"
          >
            <title>Running savings</title>
            <defs>
              <linearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#7060ee" stopOpacity=".32" />
                <stop offset="1" stopColor="#7060ee" stopOpacity=".02" />
              </linearGradient>
            </defs>
            {[16, 58, 100, 142].map((n) => (
              <path
                key={n}
                stroke="currentColor"
                opacity=".15"
                strokeDasharray="4 4"
                d={`M 10 ${n} h 480`}
              />
            ))}
            <path className="area" d={`M ${line} L490 154 L10 154 Z`} fill="url(#fade)" />
            <path
              d={`M${line}`}
              fill="none"
              stroke="#7867ee"
              strokeWidth="3"
              strokeLinejoin="round"
              strokeLinecap="round"
              pathLength="1"
              className="trace"
            />
            <path d={`M${x(idx)} 12 V152`} stroke="#8b7af6" strokeDasharray="4 4" />
            <circle
              cx={x(idx)}
              cy={y(values[idx])}
              r="6"
              fill="#5946ce"
              stroke="white"
              strokeWidth="3"
            />
          </svg>
        </div>
        <div className="axis">
          {rows
            .filter((_, i) => i % Math.ceil(rows.length / 6) === 0 || i === rows.length - 1)
            .map((r) => (
              <small key={r.key}>{r.label.slice(0, 3)}</small>
            ))}
        </div>
        <input
          className="sr"
          type="range"
          aria-label="Inspect running savings"
          min="0"
          max={rows.length - 1}
          value={idx}
          onChange={(e) => set(Number(e.target.value))}
          aria-valuetext={`${rows[idx].key} ${money(values[idx])}`}
        />
      </section>
      <section className="card">
        <h3>Spending by category</h3>
        <div className="ring">
          <svg viewBox="0 0 120 120" role="img" aria-label="Category breakdown">
            <title>Spending by category</title>
            <circle cx="60" cy="60" r="50" stroke="var(--border)" />
            {cats.map((c, i) => {
              const size = (100 * c.spent) / spent,
                offset = start;
              start += size;
              return (
                <circle
                  key={c.category}
                  cx="60"
                  cy="60"
                  r="50"
                  pathLength="100"
                  stroke={colors[i]}
                  strokeDasharray={`${Math.max(0.01, size - (cats.length > 1 ? 0.65 : 0))} 100`}
                  strokeDashoffset={-offset}
                />
              );
            })}
          </svg>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable legend must accept keyboard scrolling */}
          <section className="keylist" tabIndex={0} aria-label="Category percentages">
            {!cats.length && <p>Spending will appear here.</p>}
            {cats.map((c, i) => (
              <div className="key" key={c.category}>
                <svg width="10" height="10" aria-hidden="true">
                  <circle cx="5" cy="5" r="5" fill={colors[i]} />
                </svg>
                {c.category}
                <b>{Math.round((100 * c.spent) / spent)}%</b>
              </div>
            ))}
          </section>
        </div>
      </section>
    </div>
  );
}
export function Row({ entry, open }: { entry: Personal; open: (entry: Personal) => void }) {
  const Icon = icons[entry.category];
  return (
    <button type="button" className="row txn" onClick={() => open(entry)}>
      <i>
        <Icon />
      </i>
      <span>
        <b>{entry.title}</b>
        <small>
          {[entry.category, entry.subcategory, entry.circle || entry.account, entry.day]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </span>
      <b className={entry.kind === "income" ? "positive" : ""}>
        {entry.kind === "income" ? "+" : "−"}
        {money(entry.amount)}
      </b>
      <ChevronRight />
    </button>
  );
}
export function Calendar({
  data,
  period,
  select,
  add,
  open,
}: {
  data: Statement;
  period: string;
  select: (m: string) => void;
  add: (day: string) => void;
  open: (e: Personal) => void;
}) {
  const [active, focus] = useState(today().startsWith(period) ? today() : `${period}-01`);
  const rows = rollup(period, data);
  const peak = Math.max(1, ...rows.map((r) => r.spent));
  const current = rows.find((r) => r.key === active) ?? rows[0];
  if (period.length === 4)
    return (
      <div className="grid annual">
        {rows.map((r, i) => (
          <button type="button" key={r.key} className="card group" onClick={() => select(r.key)}>
            <div className="line">
              <h3>{months[i]}</h3>
              <ChevronRight />
            </div>
            <strong>{money(r.net)}</strong>
            <small>
              In {money(r.income)} · Out {money(r.spent)}
            </small>
            <progress
              max={peak}
              value={r.spent}
              aria-label={`${r.label} expense relative to peak month`}
            />
            <small>{r.rows.length} transactions</small>
          </button>
        ))}
      </div>
    );
  const offset = (new Date(`${period}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  return (
    <>
      <section className="card calendar">
        <h3>
          <CalendarDays /> {monthTitle(period)}
        </h3>
        <div className="month-days">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label) => (
            <small key={label}>{label}</small>
          ))}
          {Array.from({ length: offset }, (_, i) => (
            <span key={`pad${i.toString()}`} />
          ))}
          {rows.map((r) => (
            <button
              type="button"
              key={r.key}
              aria-description={`${r.key} net ${money(r.net)}`}
              aria-pressed={current.key === r.key}
              className={r.spent > peak * 0.65 ? "high" : r.spent ? "tint" : ""}
              onClick={() => focus(r.key)}
            >
              <b>{Number(r.label)}</b>
              {r.rows.length > 0 && (
                <small className={r.net < 0 ? "negative" : "positive"}>
                  {r.net > 0 ? "+" : ""}
                  {compact(r.net)}
                </small>
              )}
            </button>
          ))}
        </div>
      </section>
      <section className="card">
        <div className="line wrap">
          <h3>{current.key}</h3>
          <button type="button" onClick={() => add(current.key)}>
            <Plus />
            Add on this day
          </button>
        </div>
        <p className="calendar-summary">
          In {money(current.income)} · Out {money(current.spent)} · Net {money(current.net)}
        </p>
        {current.rows.map((e) => (
          <Row key={e.id} entry={e} open={open} />
        ))}
        {!current.rows.length && <p>No transactions on this date.</p>}
      </section>
    </>
  );
}
