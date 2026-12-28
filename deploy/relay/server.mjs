// A dedicated encrypted-group gateway. No workspace credentials or financial plaintext.
import { createHash, randomBytes } from "node:crypto";
import express from "express";
import helmet from "helmet";
import pg from "pg";

const connectionString = process.env.RELAY_DATABASE_URL;
if (!connectionString) throw Error("Set RELAY_DATABASE_URL for the restricted sm_relay login");
const allowed = process.env.RELAY_WEB_ORIGIN;
if (allowed && new URL(allowed).origin !== allowed) throw Error("Expected one web origin");
const config = { connectionString, connectionTimeoutMillis: 5000, statement_timeout: 10000 };
const db = new pg.Pool({ ...config, max: 12 });
const digest = (token) => createHash("sha256").update(token).digest("hex");
const app = express();
app.disable("x-powered-by");
app.use(helmet());
if (process.env.RELAY_TRUST_PROXY === "1") app.set("trust proxy", 1);
const counts = new Map();
setInterval(() => counts.clear(), 60000).unref();
function over(key, limit) {
  if (!counts.has(key) && counts.size >= 10000) return true;
  const n = (counts.get(key) ?? 0) + 1;
  counts.set(key, n);
  return n > limit;
}
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  const origin = req.get("origin");
  if (origin) {
    if (origin !== allowed) return res.sendStatus(403);
    res.set({
      "Access-Control-Allow-Origin": allowed,
      "Access-Control-Allow-Methods": "POST",
      "Access-Control-Allow-Headers": "authorization,content-type",
      Vary: "Origin",
    });
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  if (over(req.ip, 1200)) return res.sendStatus(429);
  if (!req.is("application/json")) return res.sendStatus(415);
  next();
});
app.use(express.json({ limit: "512kb", inflate: false }));
app.post("/v1/devices", async (req, res) => {
  if (over(`new:${req.ip}`, 10) || over("all-new", 120)) return res.sendStatus(429);
  const token = randomBytes(32).toString("base64url");
  const {
    rows: [{ id }],
  } = await db.query("select auth.enrol($1) as id", [digest(token)]);
  res.json({ id, token });
});

// A single listener fans out wakeups. Waiting HTTP requests never occupy pool clients.
const waiting = new Map();
// pg can include the input URL in parsing errors. Never log connection errors verbatim.
let listener;
try {
  listener = new pg.Client(config);
} catch {
  unavailable();
}
function unavailable() {
  console.error("PostgreSQL connection failed. Restart the relay.");
  process.exit(1);
}
listener.on("error", unavailable);
listener.on("end", unavailable);
db.on("error", () => console.error("Idle database connection lost"));
listener.on("notification", ({ payload }) => {
  for (const finish of waiting.get(payload) ?? []) finish(true);
});

async function authenticated(token, action) {
  const client = await db.connect();
  try {
    await client.query("begin");
    const {
      rows: [{ id }],
    } = await client.query("select auth.identify($1) as id", [digest(token)]);
    let result;
    if (id) {
      // The caller cannot supply this context. It expires at transaction end.
      await client.query("select set_config('spendmeld.member',$1,true)", [id]);
      result = await action(client, id);
    }
    await client.query("commit");
    return result;
  } catch (e) {
    await client.query("rollback").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
const commands = new Map([
  ["sm_groups", "select public.sm_groups($1::jsonb) as data"],
  ["sm_sync", "select public.sm_sync($1::jsonb) as data"],
]);
app.post("/v1/:method", async (req, res) => {
  const op = req.params.method;
  const sql = commands.get(op);
  if (!sql && op !== "watch" && op !== "session") return res.sendStatus(404);
  const token = req.get("authorization")?.match(/^Bearer ([a-zA-Z0-9_-]{43})$/)?.[1];
  if (!token) return res.sendStatus(401);
  if (over(digest(token), 220)) return res.sendStatus(429);
  if (op === "sm_groups" && req.body?.op === "prepare") return res.sendStatus(400);
  const result = await authenticated(token, async (client, id) => {
    if (sql) {
      const {
        rows: [{ data }],
      } = await client.query(sql, [JSON.stringify(req.body)]);
      return data;
    }
    const { rows } = await client.query("select stamp from public.sm_wakes where recipient=$1", [id]);
    return { id, stamp: rows[0]?.stamp ?? "" };
  });
  if (!result) return res.sendStatus(401);
  if (op !== "watch") return res.json(result);
  if (res.destroyed) return;
  const { id, stamp } = result;
  const pending = waiting.get(id) ?? new Set();
  if (pending.size >= 4) return res.sendStatus(429);
  const finish = (changed) => {
    clearTimeout(timer);
    pending.delete(finish);
    if (!pending.size) waiting.delete(id);
    if (!res.destroyed) res.json({ stamp, changed });
  };
  const timer = setTimeout(() => finish(false), 22000);
  pending.add(finish);
  waiting.set(id, pending);
  res.once("close", () => {
    pending.delete(finish);
    clearTimeout(timer);
    if (!pending.size && waiting.get(id) === pending) waiting.delete(id);
  });
  if (req.body.stamp !== stamp) finish(true);
});
// Do not send SQL errors, raw bodies, tokens or connection strings to clients or logs.
app.use((err, _req, res, _next) => {
  const status =
    err.status === 413
      ? 413
      : err.message === "Retry next minute"
        ? 429
        : err.code === "P0001" || err.status === 400 || err.code?.startsWith("22")
          ? 400
          : 503;
  res.status(status).json({ error: "Request failed" });
});
async function start() {
  const {
    rows: [role],
  } = await db.query(`select current_user as login, rolsuper,
    has_schema_privilege(current_user,'sm_private','usage') as privileged
    from pg_roles where rolname=current_user`);
  if (role.login !== "sm_relay" || role.rolsuper || role.privileged) throw Error();
  await listener.connect();
  await listener.query("listen sm_wake");
  app.listen(Number(process.env.PORT ?? 8787), process.env.RELAY_BIND ?? "127.0.0.1", () =>
    console.log("SpendMeld relay ready"),
  );
}
start().catch(unavailable);
