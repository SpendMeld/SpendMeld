import { db } from "../db.js";
import { expression, policy } from "./timing.js";

export async function initSettings() {
  await db.query("INSERT INTO backup_settings DEFAULT VALUES ON CONFLICT DO NOTHING");
}

export async function saveSettings(value: unknown) {
  const options = policy.parse(value);
  await db.query(
    "INSERT INTO backup_settings(enabled,run_at,timezone,weekday) VALUES($1,$2,$3,$4) ON CONFLICT(singleton) DO UPDATE SET enabled=excluded.enabled,run_at=excluded.run_at,timezone=excluded.timezone,weekday=excluded.weekday,changed_at=clock_timestamp()",
    [options.enabled, options.time, options.timezone, options.weekday],
  );
}
export async function status() {
  await initSettings();
  const info = (
    await db.query(
      `SELECT enabled,run_at AS time,timezone,weekday,requested_at IS NOT NULL AS pending,
  worker_seen AS "lastCheck",keep_count AS "keep",coalesce(worker_seen>now()-interval '3 minutes',false) AS online FROM backup_settings`,
    )
  ).rows[0];
  const history = (
    await db.query(
      "SELECT id,scheduled_for IS NOT NULL AS scheduled,started_at AS started,finished_at AS finished,status,archive,bytes::float8 AS bytes,checksum,detail FROM backup_runs ORDER BY started_at DESC LIMIT 10",
    )
  ).rows;
  const lastSuccess =
    (
      await db.query(
        "SELECT finished_at FROM backup_runs WHERE status='succeeded' ORDER BY finished_at DESC LIMIT 1",
      )
    ).rows[0]?.finished_at ?? null;
  return { ...info, cron: expression(info), lastSuccess, history };
}
