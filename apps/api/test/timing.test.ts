import test from "node:test";
import assert from "node:assert/strict";
import { dueDate, expression, policy } from "../src/backups/timing.js";
import { clientEnv, outputConfig } from "../src/backups/archive.js";

const daily = { enabled: true, time: "02:15", timezone: "Asia/Kolkata", weekday: null };
const previous = new Date("2026-12-20T15:00:00Z");
test("daily due time follows local midnight and respects the off switch", () => {
  assert.equal(expression(daily), "15 2 * * *");
  const exact = new Date("2026-12-21T20:45:00Z");
  assert.equal(dueDate(daily, new Date(+exact - 1), previous), null);
  assert.equal(dueDate(daily, exact, previous), "2026-12-22");
  assert.equal(dueDate({ ...daily, enabled: false }, exact, previous), null);
  assert.equal(dueDate({ ...daily, weekday: 2 }, exact, previous), "2026-12-22");
  assert.equal(dueDate({ ...daily, weekday: 1 }, exact, previous), null);
});
test("downtime catch-up uses today's slot only and respects a later edit", () => {
  const noon = new Date("2026-12-22T06:30Z");
  assert.equal(dueDate(daily, noon, previous), "2026-12-22");
  assert.equal(dueDate(daily, noon, new Date("2026-12-22T01:00Z")), null);
  assert.equal(dueDate(daily, new Date("2026-12-22T19:00Z"), previous), null);
});
test("DST spring gap catches up and a repeated hour has the same slot", () => {
  const conf = { ...daily, timezone: "America/New_York", time: "01:30" };
  const changed = new Date("2026-01-01T00:00Z");
  for (const time of ["05:30", "06:30"])
    assert.equal(dueDate(conf, new Date(`2026-11-01T${time}Z`), changed), "2026-11-01");
  assert.equal(
    dueDate({ ...conf, time: "02:30" }, new Date("2026-03-08T07:00Z"), changed),
    "2026-03-08",
  );
});
test("invalid schedules, arbitrary paths and external plaintext hosts are refused", () => {
  for (const patch of [
    { time: "24:00" },
    { time: "00:60" },
    { time: "* * * * *" },
    { weekday: -1 },
    { weekday: 7 },
    { timezone: "Mars/Test" },
    { path: "/tmp" },
    { enabled: "yes" },
  ])
    assert.equal(policy.safeParse({ ...daily, ...patch }).success, false);
  assert.throws(() => outputConfig({ BACKUP_KEEP: "0", BACKUP_RECIPIENT: `age1${"x".repeat(58)}` }));
  const env = {
    PGHOST: "db.example.org",
    PGUSER: "outlay",
    PGDATABASE: "outlay",
    PGPASSWORD: "fixture",
  };
  assert.throws(() => clientEnv(env));
  assert.equal(clientEnv({ ...env, OUTLAY_TLS: "yes" }).PGSSLMODE, "verify-full");
});

test("backup configuration accepts both public age formats before age validation", () => {
  for (const recipient of [`age1${"x".repeat(58)}`, `age1pq1${"x".repeat(1952)}`]) {
    assert.equal(outputConfig({ BACKUP_RECIPIENT: recipient }).recipient, recipient);
  }
  for (const recipient of ["AGE-SECRET-KEY-1", "age1pq1short", "age1pq1\n"]) {
    assert.throws(() => outputConfig({ BACKUP_RECIPIENT: recipient }));
  }
});
