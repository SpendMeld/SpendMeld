import type { PoolClient } from "pg";
import { db } from "../db.js";
import { archive, outputConfig, prune } from "./archive.js";
import { dueDate } from "./timing.js";
import { initSettings } from "./settings.js";

const lockKey = 8900564;
async function claim(c: PoolClient, manual: boolean, keep: number, now: Date) {
  await c.query("BEGIN");
  try {
    const settings = (
      await c.query(
        "SELECT enabled,run_at AS time,timezone,weekday,changed_at,requested_at FROM backup_settings FOR UPDATE",
      )
    ).rows[0];
    await c.query("UPDATE backup_settings SET worker_seen=now(),keep_count=$1", [keep]);
    // The advisory lock proves any previous unfinished run lost its connection.
    await c.query(
      "UPDATE backup_runs SET status='failed',finished_at=now(),detail='Worker interrupted' WHERE status='running'",
    );
    const forced = manual || !!settings.requested_at;
    const day = forced ? null : dueDate(settings, now, settings.changed_at);
    let shouldRun = forced;
    if (day) {
      const prev = (
        await c.query(
          "SELECT count(*)::integer AS attempts, bool_or(status='succeeded') AS done, max(finished_at)>now()-interval '10 minutes' AS recent FROM backup_runs WHERE scheduled_for=$1",
          [day],
        )
      ).rows[0];
      shouldRun = !prev.done && !prev.recent && prev.attempts < 3;
    }
    let job: { id: string; started_at: Date } | undefined;
    if (shouldRun) {
      if (settings.requested_at) await c.query("UPDATE backup_settings SET requested_at=NULL");
      job = (
        await c.query(
          "INSERT INTO backup_runs(status,scheduled_for) VALUES('running',$1) RETURNING id,started_at",
          [day],
        )
      ).rows[0];
    }
    await c.query("COMMIT");
    return job;
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  }
}

export async function runTick(manual = false, now = new Date(), stop?: AbortSignal) {
  const config = outputConfig();
  await initSettings();
  const c = await db.connect();
  const lease = new AbortController();
  const lost = () => lease.abort();
  c.on("error", lost);
  let busy = false;
  try {
    const { locked } = (await c.query("SELECT pg_try_advisory_lock($1) AS locked", [lockKey])).rows[0];
    if (!locked) return "busy";
    const job = await claim(c, manual, config.keep, now);
    if (!job) return "idle";
    const heartbeat = setInterval(() => {
      if (busy) return;
      busy = true;
      c.query("UPDATE backup_settings SET worker_seen=now()")
        .catch(lost)
        .finally(() => {
          busy = false;
        });
    }, 30000).unref();
    try {
      const signal = AbortSignal.any([
        lease.signal,
        AbortSignal.timeout(2 * 60 * 60 * 1000),
        ...(stop ? [stop] : []),
      ]);
      const result = await archive(config, job.id, job.started_at, signal);
      signal.throwIfAborted();
      await c.query(
        "UPDATE backup_runs SET status='succeeded',finished_at=now(),archive=$2,bytes=$3,checksum=$4 WHERE id=$1",
        [job.id, result.filename, result.size, result.sha],
      );
      try {
        await prune(config, result.filename);
      } catch {
        console.error("Backup succeeded. Check retention and folder permissions.");
        await c.query("UPDATE backup_runs SET detail='Retention cleanup failed' WHERE id=$1", [job.id]);
      }
      return result.filename;
    } catch (e) {
      await c.query(
        "UPDATE backup_runs SET status='failed',finished_at=now(),detail='Check database access, disk space and encryption settings' WHERE id=$1 AND status='running'",
        [job.id],
      );
      throw e;
    } finally {
      clearInterval(heartbeat);
    }
  } finally {
    // Destroying the session releases the lock on every exit path, including
    // errors during cleanup. A pooled connection must never retain this lock.
    c.off("error", lost);
    c.release(true);
  }
}
