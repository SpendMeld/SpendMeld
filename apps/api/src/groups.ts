import { provider, phoneSchema } from "./sms.js";
import { Router } from "express";
import type { PoolClient } from "pg";
import { z } from "zod";
import { db, transaction } from "./db.js";
import { token, digest, limit } from "./auth.js";
import { id, amount, label, methods, simplify, Problem } from "./money.js";
export const groups = Router();
const denied = () => new Problem(404, "Group or entry unavailable");
export async function lock(
  c: PoolClient,
  gid: string,
  uid: string,
  currency: string,
  allowArchived = false,
) {
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,42))", [gid]);
  if (
    !(
      await c.query(
        "SELECT 1 FROM members JOIN circles ON circles.id=gid WHERE gid=$1 AND uid=$2 AND currency=$3 AND ($4 OR NOT archived)",
        [gid, uid, currency, allowArchived],
      )
    ).rowCount
  )
    throw denied();
}
groups.get("/", async (_req, res) => {
  res.json(
    (
      await db.query(
        `SELECT c.id,c.name,c.owner,c.default_method,c.archived,b.net::float8 AS net,
 (SELECT count(*)::int FROM members WHERE gid=c.id) AS size
 FROM circles c JOIN balances b ON b.gid=c.id WHERE b.uid=$1 AND c.currency=$2 ORDER BY c.created_at DESC`,
        [res.locals.user.id, res.locals.currency],
      )
    ).rows,
  );
});
groups.post("/", async (req, res) => {
  const uid = res.locals.user.id;
  const name = label.parse(req.body?.name);
  const method = z.enum(methods).default("equal").parse(req.body?.method);
  res.status(201).json(
    await transaction(async (c) => {
      const group = (
        await c.query(
          "INSERT INTO circles(owner,name,currency,default_method) VALUES($1,$2,$3,$4) RETURNING id,name,owner",
          [uid, name, res.locals.currency, method],
        )
      ).rows[0];
      await c.query("INSERT INTO members(gid,uid) VALUES($1,$2)", [group.id, uid]);
      return group;
    }),
  );
});
groups.post("/:gid/invite", async (req, res) => {
  const raw = token();
  const result = await db.query(
    `INSERT INTO invites SELECT $1,id,now()+interval '24 hours' FROM circles WHERE id=$2 AND owner=$3 AND currency=$4 AND NOT archived
 ON CONFLICT(gid) DO UPDATE SET digest=excluded.digest,expires=excluded.expires`,
    [digest(raw), id.parse(req.params.gid), res.locals.user.id, res.locals.currency],
  );
  if (!result.rowCount) throw denied();
  res.json({ code: raw });
});
groups.delete("/:gid/invite", async (req, res) => {
  await db.query(
    "DELETE FROM invites USING circles WHERE invites.gid=circles.id AND circles.id=$1 AND circles.owner=$2",
    [id.parse(req.params.gid), res.locals.user.id],
  );
  res.json({ ok: true });
});
groups.post("/join", async (req, res) => {
  const code = z.string().length(43).parse(req.body?.code);
  const uid = res.locals.user.id;
  res.json(
    await transaction(async (c) => {
      const invite = (
        await c.query("DELETE FROM invites WHERE digest=$1 AND expires>now() RETURNING gid", [
          digest(code),
        ])
      ).rows[0];
      if (!invite) throw new Problem(404, "Invalid or expired invite");
      const gid = invite.gid;
      await joining(c, gid, res.locals.currency);
      await c.query("INSERT INTO members(gid,uid) VALUES($1,$2)", [gid, uid]);
      return { id: gid };
    }),
  );
});
async function joining(c: PoolClient, gid: string, currency: string) {
  await c.query("SELECT pg_advisory_xact_lock(hashtextextended($1,42))", [gid]);
  if (
    !(
      await c.query("SELECT 1 FROM circles WHERE id=$1 AND currency=$2 AND NOT archived", [
        gid,
        currency,
      ])
    ).rowCount
  )
    throw new Problem(409, "Check the group currency and archive status");
  if ((await c.query("SELECT count(*)::int AS n FROM members WHERE gid=$1", [gid])).rows[0].n >= 100)
    throw new Problem(409, "Group is full");
}
groups.get("/inbox", async (_req, res) => {
  const { rows } = await db.query(
    `SELECT g.id,g.name,u.name AS sender,g.currency FROM invitations i JOIN circles g ON g.id=i.gid JOIN users u ON g.owner=u.id WHERE i.recipient=$1 AND i.expires>now() AND NOT g.archived AND NOT u.removed`,
    [res.locals.user.id],
  );
  res.json(rows);
});
groups.post("/:gid/ask", async (req, res) => {
  const target = z
    .union([z.strictObject({ email: z.email().max(254) }), z.strictObject({ phone: phoneSchema })])
    .parse(req.body);
  await limit(`invite:${res.locals.user.id}`, 20, 3600);
  await db.query(
    `INSERT INTO invitations(gid,recipient,expires)
  SELECT c.id,u.id,now()+interval '7 days' FROM circles c CROSS JOIN users u
  WHERE c.id=$1 AND c.owner=$2 AND NOT c.archived AND c.currency=$3 AND (u.email=$4 OR EXISTS(SELECT 1 FROM phone_identities p WHERE p.uid=u.id AND p.phone=$5 AND p.provider=$6)) AND NOT u.removed
   AND NOT EXISTS(SELECT 1 FROM members WHERE gid=c.id AND uid=u.id)
  ON CONFLICT(gid,recipient) DO UPDATE SET expires=excluded.expires`,
    [
      id.parse(req.params.gid),
      res.locals.user.id,
      res.locals.currency,
      "email" in target ? target.email.toLowerCase() : null,
      "phone" in target ? target.phone : null,
      provider,
    ],
  );
  // Keep the response identical for unknown addresses and numbers to avoid disclosing registration.
  res.json({ ok: true });
});
groups.post("/:gid/reply", async (req, res) => {
  const gid = id.parse(req.params.gid),
    uid = res.locals.user.id;
  const accept = z.boolean().parse(req.body?.accept);
  await transaction(async (c) => {
    if (
      !(
        await c.query("DELETE FROM invitations WHERE gid=$1 AND recipient=$2 AND expires>now()", [
          gid,
          uid,
        ])
      ).rowCount
    )
      throw denied();
    if (accept) {
      await joining(c, gid, res.locals.currency);
      await c.query("INSERT INTO members(gid,uid) VALUES($1,$2)", [gid, uid]);
    }
  });
  res.json({ ok: true });
});
groups.post("/:gid/archive", async (req, res) => {
  const gid = id.parse(req.params.gid),
    uid = res.locals.user.id;
  const archive = z.boolean().parse(req.body?.archived);
  await transaction(async (c) => {
    await lock(c, gid, uid, res.locals.currency, true);
    if (
      archive &&
      (
        await c.query(
          "SELECT 1 FROM balances WHERE gid=$1 AND net<>0 UNION ALL SELECT 1 FROM entries WHERE gid=$1 AND state='pending' LIMIT 1",
          [gid],
        )
      ).rowCount
    )
      throw new Problem(409, "Settle all balances before archiving");
    if (
      !(await c.query("UPDATE circles SET archived=$1 WHERE id=$2 AND owner=$3", [archive, gid, uid]))
        .rowCount
    )
      throw denied();
  });
  res.json({ ok: true });
});
groups.get("/:gid", async (req, res) => {
  const gid = id.parse(req.params.gid);
  const offset = z.coerce.number().int().min(0).max(1000000).default(0).parse(req.query.offset);
  const uid = res.locals.user.id;
  const members = (
    await db.query(
      `SELECT b.uid,b.net::float8 AS net,u.name,u.removed FROM balances b JOIN users u ON u.id=b.uid
 WHERE b.gid=$1 AND EXISTS(SELECT 1 FROM members JOIN circles ON circles.id=gid WHERE gid=$1 AND uid=$2 AND currency=$3) ORDER BY b.uid`,
      [gid, uid, res.locals.currency],
    )
  ).rows;
  if (!members.length) throw denied();
  const entries = (
    await db.query(
      `SELECT e.id,payer,title,category,kind,day::text,method,state,amount::float8,
 (SELECT json_agg(json_build_object('uid',p.uid,'amount',p.amount)) FROM parts p WHERE p.entry_id=e.id) AS parts,
 (SELECT json_agg(json_build_object('uid',p.uid,'amount',p.amount)) FROM contributions p WHERE p.entry_id=e.id) AS contributions
 FROM entries e WHERE e.gid=$1 ORDER BY created_at DESC,id LIMIT 51 OFFSET $2`,
      [gid, offset],
    )
  ).rows;
  res.json({
    members,
    transfers: simplify(members.filter((m) => !m.removed)),
    entries: entries.slice(0, 50),
    more: entries.length > 50,
  });
});
async function validatePayment(c: PoolClient, gid: string, from: string, to: string, value: number) {
  const { rows } = await c.query(
    "SELECT uid,net FROM balances JOIN users u ON u.id=uid WHERE NOT u.removed AND gid=$1 AND uid IN ($2,$3)",
    [gid, from, to],
  );
  const net = (uid: string) => Number(rows.find((r) => r.uid === uid)?.net ?? 0);
  if (from === to || -net(from) < value || net(to) < value)
    throw new Problem(409, "Payment exceeds the current balance");
}
groups.post("/:gid/pay", async (req, res) => {
  const gid = id.parse(req.params.gid),
    uid = res.locals.user.id;
  const data = z.strictObject({ to: id, amount, requestId: id }).parse(req.body);
  res.status(201).json(
    await transaction(async (c) => {
      await lock(c, gid, uid, res.locals.currency);
      await validatePayment(c, gid, uid, data.to, data.amount);
      if (
        (
          await c.query("SELECT 1 FROM entries WHERE gid=$1 AND payer=$2 AND state='pending'", [
            gid,
            uid,
          ])
        ).rowCount
      )
        throw new Problem(409, "Resolve the pending payment first");
      const entry = (
        await c.query(
          `INSERT INTO entries(request_id,gid,payer,title,kind,category,amount,day,state,method,currency)
 VALUES($1,$2,$3,'Settlement','settlement','Other',$4,current_date,'pending','exact',$5) RETURNING id`,
          [data.requestId, gid, uid, data.amount, res.locals.currency],
        )
      ).rows[0];
      await c.query("INSERT INTO parts VALUES($1,$2,$3,$4)", [entry.id, gid, data.to, data.amount]);
      return entry;
    }),
  );
});
groups.post("/:gid/decision", async (req, res) => {
  const gid = id.parse(req.params.gid),
    uid = res.locals.user.id;
  const data = z.strictObject({ entry: id, accept: z.boolean() }).parse(req.body);
  await transaction(async (c) => {
    await lock(c, gid, uid, res.locals.currency);
    const row = (
      await c.query(
        `SELECT e.payer,e.amount,p.uid FROM entries e JOIN parts p ON e.id=p.entry_id
 WHERE e.id=$1 AND e.gid=$2 AND e.kind='settlement' AND state='pending'`,
        [data.entry, gid],
      )
    ).rows[0];
    if (!row || (row.uid !== uid && (data.accept || row.payer !== uid))) throw denied();
    if (data.accept) await validatePayment(c, gid, row.payer, uid, Number(row.amount));
    await c.query("UPDATE entries SET state=$1,changed_at=now() WHERE id=$2", [
      data.accept ? "posted" : "rejected",
      data.entry,
    ]);
  });
  res.json({ ok: true });
});
