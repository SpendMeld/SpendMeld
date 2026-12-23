import { scale } from "./contracts.js";
import { Router } from "express";
import { z } from "zod";
import { db } from "./db.js";
import { amount, category, Problem } from "./money.js";
export const reports = Router();
const month = z
  .string()
  .regex(/^(19\d\d|20\d\d|21\d\d|2200)-(0[1-9]|1[0-2])$/)
  .transform((s) => `${s}-01`);
reports.put("/budgets", async (req, res) => {
  const b = z.strictObject({ month, category, amount: amount.or(z.literal(0)) }).parse(req.body);
  const key = [res.locals.user.id, b.month, b.category, res.locals.currency];
  if (b.amount)
    await db.query(
      "INSERT INTO budgets VALUES($1,$2,$3,$5,$4) ON CONFLICT(uid,month,category,currency) DO UPDATE SET amount=excluded.amount",
      [...key, b.amount],
    );
  else
    await db.query("DELETE FROM budgets WHERE uid=$1 AND month=$2 AND category=$3 AND currency=$4", key);
  res.json({ ok: true });
});
reports.get("/report", async (req, res) => {
  const args = [res.locals.user.id, month.parse(req.query.month), res.locals.currency];
  const trend = await db.query(
    `SELECT to_char(d,'YYYY-MM') AS month,
 coalesce(sum(amount) FILTER(WHERE kind='income'),0)::float8 AS income,
 coalesce(sum(amount) FILTER(WHERE kind='expense'),0)::float8 AS spent
 FROM generate_series($2::date-interval '5 months',$2::date,interval '1 month') d
 LEFT JOIN personal p ON p.uid=$1 AND p.currency=$3 AND p.day>=d AND p.day<d+interval '1 month'
 GROUP BY d ORDER BY d`,
    args,
  );
  const categories = await db.query(
    `WITH spending AS (
 SELECT category,sum(amount) AS spent FROM personal WHERE uid=$1 AND currency=$3 AND day>=$2::date AND day<$2::date+interval '1 month'
 AND kind='expense' GROUP BY category)
 SELECT category,coalesce(spent,0)::float8 AS spent,coalesce(b.amount,0)::float8 AS budget
 FROM spending FULL JOIN (SELECT * FROM budgets WHERE uid=$1 AND month=$2 AND currency=$3) b USING(category)
 ORDER BY 2 DESC,1`,
    args,
  );
  res.json({ trend: trend.rows, categories: categories.rows });
});
function csv(value: unknown) {
  const s = String(value ?? "");
  return `"${/^[\s=+@-]/.test(s) ? "'" : ""}${s.replaceAll('"', '""')}"`;
}
reports.get(["/entries", "/export"], async (req, res) => {
  const q = z
    .object({
      month,
      search: z.string().max(90).default(""),
      category: category.optional(),
      offset: z.coerce.number().int().min(0).max(1000000).default(0),
    })
    .parse(req.query);
  const download = req.path === "/export";
  const { rows } = await db.query(
    `SELECT p.id,p.day::text,p.title,p.category,p.kind,p.amount::float8,p.gid,c.name AS circle
 FROM personal p LEFT JOIN circles c ON c.id=p.gid
 WHERE p.uid=$1 AND p.currency=$7 AND p.day>=$2::date AND p.day<$2::date+interval '1 month'
 AND strpos(lower(p.title),lower($3))>0 AND ($4::text IS NULL OR p.category=$4)
 ORDER BY p.day DESC,p.created_at DESC,p.id LIMIT $5 OFFSET $6`,
    [
      res.locals.user.id,
      q.month,
      q.search,
      q.category,
      download ? 10001 : 51,
      download ? 0 : q.offset,
      res.locals.currency,
    ],
  );
  if (download) {
    if (rows.length > 10000) throw new Problem(400, "Narrow the filters to 10,000 rows");
    const data = rows.map((r) =>
      [
        r.day,
        r.title,
        r.category,
        r.kind,
        (r.amount / scale(res.locals.currency)).toFixed(scale(res.locals.currency) === 1 ? 0 : 2),
        r.circle,
      ]
        .map(csv)
        .join(","),
    );
    res
      .attachment(`outlay-${q.month.slice(0, 7)}.csv`)
      .type("text/csv")
      .send(
        [`Date,Description,Category,Type,Amount ${res.locals.currency},Group`, ...data].join("\r\n"),
      );
  } else res.json({ entries: rows.slice(0, 50), more: rows.length > 50 });
});
