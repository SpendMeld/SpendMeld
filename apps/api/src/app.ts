import { backups } from "./backups/routes.js";
import { books } from "./books.js";
import { currencySchema, entryInput } from "./contracts.js";
import { schedules } from "./schedules.js";
import express, { type ErrorRequestHandler } from "express";
import helmet from "helmet";
import { z } from "zod";
import { db, transaction } from "./db.js";
import { auth, origin } from "./auth.js";
import { groups, lock } from "./groups.js";
import { Problem, id, split } from "./money.js";
import { reports } from "./reports.js";
export const app = express();
app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use(helmet());
app.get("/health", (_req, res) => res.json({ ok: true }));
app.get("/ready", async (_req, res) => {
  await db.query("SELECT 1 FROM entries LIMIT 1");
  res.json({ ok: true });
});
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  res.locals.currency = currencySchema.parse(req.get("X-Currency") ?? "INR");
  res.locals.native =
    req.get("X-Outlay") === "native" &&
    [undefined, "capacitor://localhost", "https://localhost"].includes(req.get("Origin"));
  const validClient = res.locals.native || (req.get("Origin") === origin && req.get("X-Outlay") === "1");
  if (!["GET", "HEAD"].includes(req.method) && (!validClient || !req.is("application/json")))
    throw new Problem(403, "Invalid origin or request type");
  next();
});
app.use(express.json({ limit: "24kb", inflate: false }));
app.use("/api", auth);
app.use("/api/backups", backups);
app.use("/api/groups", groups);
app.use("/api", reports);
app.use("/api/schedules", schedules);
app.use("/api", books);
app.post("/api/entries", async (req, res) => {
  const data = entryInput.parse(req.body),
    uid = res.locals.user.id;
  if (!!data.group !== !!data.split || (data.group && data.kind === "income"))
    throw new Problem(400, "Invalid shared entry");
  if (data.monthly && data.group) throw new Problem(400, "Monthly entries must be personal");
  if (data.monthly && data.day < `${new Date().toISOString().slice(0, 7)}-01`)
    throw new Problem(400, "Start monthly entries this month or later");
  const parts = data.split ? split(data.amount, data.split) : [];
  const entry = await transaction(async (c) => {
    if (
      data.wallet &&
      !(
        await c.query("SELECT id FROM wallets WHERE uid=$1 AND id=$2 AND currency=$3", [
          uid,
          data.wallet,
          res.locals.currency,
        ])
      ).rowCount
    )
      throw new Problem(404, "Account unavailable");
    if (data.group) {
      await lock(c, data.group, uid, res.locals.currency);
      if (data.contributions && !data.contributions.some((p) => p.uid === uid))
        throw new Problem(400, "The recorder must contribute to this bill");
      const people = [...new Set([...parts, ...(data.contributions ?? [])].map((p) => p.uid))];
      const members = await c.query(
        "SELECT uid FROM members JOIN users u ON u.id=uid WHERE NOT u.removed AND gid=$1 AND uid=ANY($2::uuid[])",
        [data.group, people],
      );
      if (members.rowCount !== people.length) throw new Problem(400, "Unknown participant");
    }
    const row = (
      await c.query(
        `INSERT INTO entries(payer,request_id,title,day,category,amount,kind,gid,method,wallet,tags,note,subcategory,currency)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [
          uid,
          data.requestId,
          data.title,
          data.day,
          data.category,
          data.amount,
          data.kind,
          data.group,
          data.split?.method ?? "exact",
          data.wallet,
          data.tags,
          data.note,
          data.subcategory,
          res.locals.currency,
        ],
      )
    ).rows[0];
    if (parts.length)
      await c.query(
        `INSERT INTO parts SELECT $1,$2,p.uid,p.amount FROM jsonb_to_recordset($3::jsonb) AS p(uid uuid,amount bigint)`,
        [row.id, data.group, JSON.stringify(parts)],
      );
    if (data.contributions)
      await c.query(
        `INSERT INTO contributions SELECT $1,$2,p.uid,p.amount FROM jsonb_to_recordset($3::jsonb) AS p(uid uuid,amount bigint)`,
        [row.id, data.group, JSON.stringify(data.contributions)],
      );
    if (data.monthly)
      await c.query("INSERT INTO schedules VALUES($1,($2::date+interval '1 month')::date)", [
        row.id,
        data.day,
      ]);
    return row;
  });
  res.status(201).json(entry);
});
app.delete("/api/entries/:id", async (req, res) => {
  const key = id.parse(req.params.id),
    uid = res.locals.user.id;
  await transaction(async (c) => {
    const row = (
      await c.query(
        "SELECT gid FROM entries WHERE id=$1 AND payer=$2 AND currency=$3 AND kind<>'settlement'",
        [key, uid, res.locals.currency],
      )
    ).rows[0];
    if (!row) throw new Problem(404, "Entry unavailable");
    if (row.gid) await lock(c, row.gid, uid, res.locals.currency);
    await c.query("UPDATE entries SET state='void',changed_at=now() WHERE id=$1 AND state='posted'", [
      key,
    ]);
  });
  res.json({ ok: true });
});
app.use((_req, res) => res.status(404).json({ error: "Not found" }));
const errors: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof Problem) return res.status(err.status).json({ error: err.message });
  if (err instanceof z.ZodError)
    return res.status(400).json({ error: `Invalid ${err.issues[0]?.path.join(".") || "input"}` });
  if (err.code === "23505")
    return res.status(409).json({ error: "Already exists or previously submitted" });
  if ([400, 413, 415].includes(err.status))
    return res.status(err.status).json({ error: "Invalid request body" });
  console.error("Request failed", err.code ?? err.name);
  res.status(500).json({ error: "Request failed" });
};
app.use(errors);
