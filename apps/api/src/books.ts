import { Router } from "express";
import { db, transaction } from "./db.js";
import { id, Problem } from "./money.js";
import { period, transferInput, walletInput } from "./contracts.js";
export const books = Router();
books.get("/wallets", async (_req, res) => {
  const { rows } = await db.query(
    `SELECT w.id,w.name,w.kind,w.opening::float8, (w.opening+coalesce(sum(d.delta),0))::float8 AS balance
 FROM wallets w LEFT JOIN (
 SELECT wallet,CASE WHEN kind='income' THEN amount ELSE -amount END AS delta FROM entries WHERE payer=$1 AND state='posted' AND wallet IS NOT NULL
 UNION ALL SELECT src,-amount FROM transfers WHERE uid=$1
 UNION ALL SELECT dst,amount FROM transfers WHERE uid=$1
 ) d ON w.id=d.wallet WHERE w.uid=$1 AND w.currency=$2 GROUP BY w.id ORDER BY w.name`,
    [res.locals.user.id, res.locals.currency],
  );
  res.json(rows);
});
books.post("/wallets", async (req, res) => {
  const data = walletInput.parse(req.body);
  res
    .status(201)
    .json(
      (
        await db.query(
          "INSERT INTO wallets(uid,name,kind,opening,currency) VALUES($1,$2,$3,$4,$5) RETURNING id",
          [res.locals.user.id, data.name, data.kind, data.opening, res.locals.currency],
        )
      ).rows[0],
    );
});
books.post("/transfers", async (req, res) => {
  const t = transferInput.parse(req.body);
  const result = await db.query(
    `INSERT INTO transfers(uid,request_id,src,dst,amount,day,currency)
 SELECT $1,$2,$3,$4,$5,$6,$7::text WHERE (SELECT count(*) FROM wallets WHERE uid=$1 AND currency=$7 AND id IN ($3,$4))=2 RETURNING id`,
    [res.locals.user.id, t.requestId, t.src, t.dst, t.amount, t.day, res.locals.currency],
  );
  if (!result.rowCount) throw new Problem(404, "Account unavailable");
  res.status(201).json(result.rows[0]);
});
books.delete("/transfers/:id", async (req, res) => {
  await db.query("DELETE FROM transfers WHERE id=$1 AND uid=$2 AND currency=$3", [
    id.parse(req.params.id),
    res.locals.user.id,
    res.locals.currency,
  ]);
  res.json({ ok: true });
});
books.get("/templates", async (_req, res) => {
  res.json(
    (
      await db.query(
        `SELECT id,title,category,amount::float8,kind,wallet,tags,note,subcategory
 FROM templates t JOIN entries e ON e.id=t.source WHERE t.uid=$1 AND e.payer=$1 AND e.gid IS NULL AND e.currency=$2 ORDER BY title`,
        [res.locals.user.id, res.locals.currency],
      )
    ).rows,
  );
});
books.post("/templates", async (req, res) => {
  const result = await db.query(
    `INSERT INTO templates SELECT payer,id FROM entries WHERE id=$1 AND payer=$2 AND gid IS NULL AND currency=$3 AND state='posted' RETURNING source`,
    [id.parse(req.body?.source), res.locals.user.id, res.locals.currency],
  );
  if (!result.rowCount) throw new Problem(404, "Transaction unavailable");
  res.status(201).json(result.rows[0]);
});
books.delete("/templates/:id", async (req, res) => {
  await db.query(
    "DELETE FROM templates WHERE source=$1 AND uid=$2 AND EXISTS(SELECT 1 FROM entries WHERE id=source AND currency=$3)",
    [id.parse(req.params.id), res.locals.user.id, res.locals.currency],
  );
  res.json({ ok: true });
});
books.get("/statement", async (req, res) => {
  const rawPeriod = req.query.period;
  if (typeof rawPeriod !== "string") {
    throw new Problem(400, "Invalid period");
  }
  const p = period.parse(rawPeriod);
  const args = [
    res.locals.user.id,
    p.length === 4 ? `${p}-01-01` : `${p}-01`,
    p.length === 4 ? "1 year" : "1 month",
    res.locals.currency,
  ];
  const result = await transaction(async (c) => {
    await c.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
    const entries = (
      await c.query(
        `SELECT p.id,p.day::text,p.title,p.category,p.kind,p.amount::float8,p.gid,g.name AS circle,e.wallet,w.name AS account,e.tags,e.note,e.subcategory
 FROM personal p JOIN entries e ON e.id=p.id LEFT JOIN circles g ON g.id=p.gid LEFT JOIN wallets w ON w.id=e.wallet AND w.uid=p.uid
 WHERE p.uid=$1 AND p.currency=$4 AND p.day >= $2::date AND p.day < $2::date+$3::interval ORDER BY p.day DESC,p.created_at DESC,p.id LIMIT 50001`,
        args,
      )
    ).rows;
    const transfers = (
      await c.query(
        `SELECT t.id,t.day::text,t.amount::float8,t.src,t.dst,a.name AS sender,b.name AS receiver FROM transfers t JOIN wallets a ON a.id=t.src JOIN wallets b ON b.id=t.dst
 WHERE t.uid=$1 AND t.currency=$4 AND t.day >= $2::date AND t.day < $2::date+$3::interval ORDER BY t.day DESC,t.id LIMIT 50001`,
        args,
      )
    ).rows;
    if (entries.length > 50000 || transfers.length > 50000)
      throw new Problem(413, "Statement too large. Select a shorter period.");
    const budgets = (
      await c.query(
        `SELECT category,amount::float8,to_char(month,'YYYY-MM') AS month FROM budgets WHERE uid=$1 AND currency=$4 AND month >= $2::date AND month < $2::date+$3::interval ORDER BY month,category`,
        args,
      )
    ).rows;
    return { entries, transfers, budgets };
  });
  res.json(result);
});
