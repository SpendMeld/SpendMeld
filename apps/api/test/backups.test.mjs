// A disposable test database on loopback and a separate recovery owner are required.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID, createHash } from "node:crypto";
import pg from "pg";

if (
  !["127.0.0.1", "localhost"].includes(process.env.PGHOST) ||
  process.env.DATABASE_URL ||
  !process.env.TEST_BACKUP_OWNER ||
  !process.env.TEST_BACKUP_PASSWORD
)
  throw Error("Requires disposable local PG fields, TEST_BACKUP_OWNER and TEST_BACKUP_PASSWORD.");
const owner = {
  ...process.env,
  PGUSER: process.env.TEST_BACKUP_OWNER,
  PGPASSWORD: process.env.TEST_BACKUP_PASSWORD,
};
const { db } = await import("../src/db.ts");
const { runTick } = await import("../src/backups/worker.ts");
const { saveSettings, status } = await import("../src/backups/settings.ts");
const { prepare, outputConfig } = await import("../src/backups/archive.ts");

test("whole encrypted archive, schedule, overlap, retention, failure and isolated restore", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "outlay-drill-"));
  t.after(async () => {
    await db.end();
    rmSync(dir, { force: true, recursive: true });
  });
  const identity = join(dir, "key");
  execFileSync("age-keygen", ["-o", identity], { stdio: "ignore" });
  process.env.BACKUP_RECIPIENT = execFileSync("age-keygen", ["-y", identity], {
    encoding: "utf8",
  }).trim();
  process.env.BACKUP_KEEP = "2";
  process.env.BACKUP_DIR = dir;
  const config = outputConfig();
  await prepare(config);
  const baseline = await status();
  assert.equal(baseline.enabled, false);
  assert.equal(baseline.history.length, 0, "Use a fresh test database");
  assert.equal(await runTick(), "idle");
  const id = randomUUID();
  await db.query("INSERT INTO users(id,name,email,hash) VALUES($1,'Fixture',$2,'')", [
    id,
    `${id}@example.org`,
  ]);
  await db.query("INSERT INTO sessions(digest,uid,expires) VALUES ($1,$2,now()+interval '1 hour')", [
    randomUUID(),
    id,
  ]);
  await db.query(
    "INSERT INTO entries(payer,request_id,title,category,kind,amount,day,currency,method) VALUES($1,$2,'Drill expense','Food','expense',98765,current_date,'INR','equal')",
    [id, randomUUID()],
  );
  const daily = { enabled: true, time: "02:00", timezone: "Asia/Kolkata", weekday: null };
  await saveSettings(daily);
  const slot = new Date("2188-02-20T20:30Z");
  assert.equal(await runTick(false, new Date(+slot - 1)), "idle");
  const results = await Promise.all([runTick(false, slot), runTick(false, slot)]);
  const files = () => readdirSync(dir).filter((name) => name.endsWith(".dump.age"));
  assert.equal(files().length, 1);
  assert.ok(results.includes("busy") || results.includes("idle"));
  assert.equal(await runTick(false, slot), "idle");
  const name = files()[0];
  const file = join(dir, name);
  const content = readFileSync(file);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  assert.match(content.subarray(0, 30).toString(), /^age-encryption.org\/v1/);
  assert.ok(!content.includes("Drill expense"));
  const sha = createHash("sha256").update(content).digest("hex");
  assert.equal(readFileSync(`${file}.sha256`, "utf8"), `${sha}  ${name}\n`);
  assert.equal((await status()).history[0].checksum, sha);
  const restore = (f, key) =>
    spawnSync("bash", ["scripts/restore-backup.sh", f, key], { env: owner, encoding: "utf8" });
  const wrong = join(dir, "wrong");
  execFileSync("age-keygen", ["-o", wrong], { stdio: "ignore" });
  assert.notEqual(restore(file, wrong).status, 0);
  const altered = join(dir, "altered");
  writeFileSync(altered, content.subarray(0, content.length - 1));
  writeFileSync(`${altered}.sha256`, sha);
  assert.match(restore(altered, identity).stderr, /Checksum mismatch/);
  const result = restore(file, identity);
  assert.equal(result.status, 0, result.stderr);
  const database = result.stdout.match(
    /Recovery database (outlay_restore_\d{8}_\d{6}_[a-f0-9]{8})\n/,
  )?.[1];
  assert.ok(database);
  const copy = new pg.Client({ database, user: owner.PGUSER, password: owner.PGPASSWORD });
  await copy.connect();
  try {
    const entry = (await copy.query("SELECT amount::integer,title FROM entries WHERE payer=$1", [id]))
      .rows[0];
    assert.deepEqual(entry, { amount: 98765, title: "Drill expense" });
    assert.equal((await copy.query("SELECT 1 FROM sessions")).rowCount, 0);
    assert.equal((await copy.query("SELECT enabled FROM backup_settings")).rows[0].enabled, false);
  } finally {
    await copy.end();
  }
  console.info("Verified restored expense and excluded sessions in", database);
  await saveSettings({ ...daily, enabled: false });
  assert.equal(await runTick(false, new Date(+slot + 86400000)), "idle");
  writeFileSync(join(dir, "keep-me.dump.age"), "unrelated");
  await db.query("UPDATE backup_settings SET requested_at=now()");
  await runTick();
  assert.equal((await status()).pending, false);
  assert.equal(files().length, 3);
  const newest = await runTick(true);
  assert.equal(files().length, 3);
  assert.ok(files().includes(newest));
  assert.ok(files().includes("keep-me.dump.age"));
  assert.ok(!files().includes(name));
  const stable = files();
  process.env.BACKUP_DIR = join(dir, "keep-me.dump.age");
  await assert.rejects(runTick(true));
  assert.deepEqual(files(), stable);
  assert.ok(!readdirSync(dir).some((name) => name.endsWith(".partial")));
  assert.equal((await status()).history[0].status, "failed");
  // Use the broken destination for a future scheduled day. Advance the
  // retry window without sleeping. A fourth attempt must never be claimed.
  await saveSettings(daily);
  const retryDay = new Date(+slot + 2 * 86400000);
  for (let i = 0; i < 3; i++) {
    await assert.rejects(runTick(false, retryDay));
    assert.equal(await runTick(false, retryDay), "idle");
    await db.query(
      "UPDATE backup_runs SET finished_at=now()-interval '11 minutes' WHERE status='failed'",
    );
  }
  assert.equal(await runTick(false, retryDay), "idle");
  assert.equal((await status()).history.filter((r) => r.scheduled && r.status === "failed").length, 3);
  assert.deepEqual(files(), stable);
  await saveSettings({ ...daily, enabled: false });
});
