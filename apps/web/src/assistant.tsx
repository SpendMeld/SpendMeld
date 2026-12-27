import { useState } from "react";
import { Sparkles, ArrowUpRight } from "lucide-react";
import { categories, money, today, useRead } from "./core";
import { currency, monthTitle, shiftMonth, totals, type Statement } from "./finance";

// Match Flutter's on-device intent examples. The statement is the only source of amounts.
const examples = {
  income: ["income", "earn earned earnings", "salary", "money received"],
  net: ["balance", "net", "save saved savings", "left over", "cash flow"],
  top: [
    "biggest category",
    "most spending",
    "top expenses",
    "highest spend",
    "largest category",
    "where money go",
  ],
  count: ["count", "many transactions", "number purchases"],
  spend: ["spent", "spending", "expenses", "spend", "cost", "paid", "total"],
};
const tokens = (s: string) => new Set(s.toLowerCase().match(/[a-z]+/g));
function answer(question: string, statement: Statement) {
  const words = tokens(question);
  const matches = categories.filter((c) => words.has(c.toLowerCase()));
  if (matches.length > 1) return "Ask about one category at a time.";
  const category = matches[0],
    label = category ?? "All categories";
  const data = statement.entries.filter((e) => !category || category === e.category);
  let best = 0,
    intent = category ? "spend" : "";
  for (const [key, phrases] of Object.entries(examples)) {
    for (const phrase of phrases) {
      const sample = tokens(phrase);
      const score =
        [...sample].filter((t) => words.has(t)).length /
        Math.sqrt(sample.size * Math.max(1, words.size));
      if (score > best) {
        best = score;
        intent = key;
      }
    }
  }
  const values = totals(data);
  switch (intent) {
    case "income":
      return `${label} · Income ${money(values.income)}`;
    case "net":
      return `${label} · Income minus expenses ${money(values.net)}`;
    case "count":
      return `${label} · ${data.length} entries`;
    case "spend":
      return `${label} · Spent ${money(values.spent)}`;
    case "top": {
      const sums = new Map<string, number>();
      for (const e of data)
        if (e.kind === "expense") sums.set(e.category, (sums.get(e.category) ?? 0) + e.amount);
      const top = [...sums].sort((a, b) => b[1] - a[1])[0];
      return top ? `Largest spending category · ${top[0]} · ${money(top[1])}` : "No matching expenses.";
    }
    default:
      return "Try a question about income, spending, savings, transaction count or your top category.";
  }
}
export function Assistant({ period, version }: { period: string; version: number }) {
  const now = today().slice(0, 7),
    previous = shiftMonth(now, -1),
    year = now.slice(0, 4);
  const [selected, choose] = useState(period);
  const [draft, edit] = useState("");
  const [question, ask] = useState("");
  const { data, error } = useRead<Statement>(question ? `/statement?period=${selected}` : "", version);
  function send(text: string) {
    const q = text.trim().toLowerCase();
    if (!q) return;
    if (q.includes("last month")) choose(previous);
    else if (q.includes("this month")) choose(now);
    else if (q.includes("this year")) choose(year);
    ask(text.trim());
    edit("");
  }
  return (
    <div className="assistant-panel">
      <section className="card">
        <div className="feature-symbol">
          <Sparkles />
        </div>
        <h2>Personal AI Finance Assistant</h2>
        <p>
          Ask about one category or your whole statement. English questions stay in this browser. Answers
          use posted entries and your share of group bills.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send(draft);
          }}
        >
          <label>
            Statement period
            <select
              value={selected}
              onChange={(e) => {
                choose(e.target.value);
                ask("");
              }}
            >
              {[...new Set([period, now, previous, year])].map((v) => (
                <option key={v} value={v}>
                  {monthTitle(v)} · {currency}
                </option>
              ))}
            </select>
          </label>
          <label>
            Question
            <input
              required
              value={draft}
              onChange={(e) => edit(e.target.value)}
              maxLength={160}
              placeholder="How much did I spend on food?"
              autoComplete="off"
            />
          </label>
          <button type="submit" className="primary" disabled={!draft.trim()}>
            Ask assistant
          </button>
        </form>
        {question && (
          <div className="answer" role="status">
            <small>
              {monthTitle(selected)} · {currency}
            </small>
            <p>{question}</p>
            <strong>{error ?? (data ? answer(question, data) : "Reading statement…")}</strong>
          </div>
        )}
      </section>
      <section className="card prompts">
        <h3>Try a question</h3>
        {[
          "Food spending last month",
          "Top expenses",
          "What was my income?",
          "How much did I save?",
          "How many transactions?",
        ].map((q) => (
          <button type="button" key={q} onClick={() => send(q)}>
            {q}
            <ArrowUpRight />
          </button>
        ))}
        <p>
          Short questions work best. Check the period and category in each answer. This tool matches
          common phrases locally.
        </p>
      </section>
    </div>
  );
}
