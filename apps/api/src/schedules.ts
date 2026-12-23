import { Router } from "express";
import { db } from "./db.js";
import { id } from "./money.js";
export const schedules = Router();
schedules.get("/", async (_req, res) => {
  res.json(
    (
      await db.query(
        `SELECT source,e.title,e.amount::float8,e.kind,s.due::text
 FROM schedules s JOIN entries e ON e.id=s.source WHERE e.payer=$1 AND e.currency=$2 ORDER BY s.due`,
        [res.locals.user.id, res.locals.currency],
      )
    ).rows,
  );
});
schedules.delete("/:source", async (req, res) => {
  await db.query(
    "DELETE FROM schedules s USING entries e WHERE s.source=e.id AND e.payer=$1 AND e.id=$2 AND e.currency=$3",
    [res.locals.user.id, id.parse(req.params.source), res.locals.currency],
  );
  res.json({ ok: true });
});
// One due occurrence per rule per pass. SKIP LOCKED lets multiple API replicas cooperate.
// Always derive the next date from the original anchor, including after February.
export async function postDue(today?: string) {
  return db.query(
    `WITH due AS MATERIALIZED (
 SELECT s.source,s.due,e.payer,e.title,e.category,e.amount,e.kind,e.wallet,e.note,e.tags,e.subcategory,e.currency,extract(day FROM e.day)::int AS anchor
 FROM schedules s JOIN entries e ON e.id=s.source
 WHERE s.due<=coalesce($1::date,(now() AT TIME ZONE 'Asia/Kolkata')::date)
 ORDER BY s.due LIMIT 200 FOR UPDATE OF s SKIP LOCKED
 ), posted AS (
 INSERT INTO entries(payer,request_id,title,day,category,amount,kind,method,wallet,note,tags,subcategory,currency)
 SELECT payer,gen_random_uuid(),title,due,category,amount,kind,'exact',wallet,note,tags,subcategory,currency FROM due
 )
 UPDATE schedules s SET due=least(
 (date_trunc('month',d.due)+interval '1 month')::date+d.anchor-1,
 (date_trunc('month',d.due)+interval '2 months')::date-1)
 FROM due d WHERE d.source=s.source`,
    [today],
  );
}
