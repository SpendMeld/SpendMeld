import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
process.env.BACKUP_ADMIN_ID = randomUUID();
const { app } = await import("../src/app.ts");
const { db } = await import("../src/db.ts");
const { token, digest } = await import("../src/tokens.ts");
test("backup settings are restricted to the configured identity and manual jobs coalesce", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.end();
  });
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function member(id) {
    const raw = token();
    await db.query("INSERT INTO users(id,name,email,hash) VALUES ($1,'Operator',$2,'')", [
      id,
      `${id}@example.org`,
    ]);
    await db.query("INSERT INTO sessions(digest,uid,expires) VALUES ($1,$2,now()+interval '1 hour')", [
      digest(raw),
      id,
    ]);
    return raw;
  }
  const admin = await member(process.env.BACKUP_ADMIN_ID),
    other = await member(randomUUID());
  async function call(raw, method = "GET", path = "/backups", body, expected = 200) {
    const response = await fetch(base + path, {
      method,
      headers: {
        "X-Outlay": "native",
        Authorization: `Bearer ${raw}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, expected, data.error ?? path);
    return data;
  }
  assert.equal((await call(admin, "GET", "/me")).canManageBackups, true);
  assert.equal((await call(other, "GET", "/me")).canManageBackups, false);
  await call(token(), "GET", "/backups", undefined, 401);
  await call(other, "GET", "/backups", undefined, 403);
  const choices = { enabled: true, time: "20:54", timezone: "Asia/Kolkata", weekday: 6 };
  await call(other, "PUT", "/backups", choices, 403);
  await call(other, "POST", "/backups/run", {}, 403);
  const info = await call(admin);
  assert.equal(info.enabled, false);
  await call(admin, "POST", "/backups/run", {}, 409);
  await call(admin, "PUT", "/backups", { ...choices, timezone: "Fake/Place" }, 400);
  await call(admin, "PUT", "/backups", { ...choices, command: "anything" }, 400);
  const saved = await call(admin, "PUT", "/backups", choices);
  assert.equal(saved.cron, "54 20 * * 6");
  assert.equal((await call(admin)).time, "20:54");
  await db.query("UPDATE backup_settings SET worker_seen=now()");
  assert.equal((await call(admin, "POST", "/backups/run", {}, 202)).pending, true);
  await call(admin, "POST", "/backups/run", {}, 409);
  await db.query("UPDATE backup_settings SET worker_seen=NULL,requested_at=NULL");
  const off = await call(admin, "PUT", "/backups", {
    enabled: false,
    time: info.time,
    timezone: info.timezone,
    weekday: info.weekday,
  });
  assert.equal(off.enabled, false);
});
