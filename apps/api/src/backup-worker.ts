import { Cron } from "croner";
import { db } from "./db.js";
import { clientEnv, outputConfig, prepare } from "./backups/archive.js";
import { initSettings, saveSettings, status } from "./backups/settings.js";
import { runTick } from "./backups/worker.js";

const [command = "serve", time, timezone = "Asia/Kolkata", weekday] = process.argv.slice(2);
async function execute() {
  if (command === "health") {
    const result = await db.query(
      "SELECT 1 FROM backup_settings WHERE worker_seen > now()-interval '3 minutes'",
    );
    if (!result.rowCount) process.exitCode = 1;
    return;
  }
  if (command === "status") {
    console.log(JSON.stringify(await status(), null, 2));
    return;
  }
  if (command === "disable") {
    await initSettings();
    await db.query("UPDATE backup_settings SET enabled=false, changed_at=now()");
    console.info("Scheduled backups disabled. Existing archives remain.");
    return;
  }
  if (command === "enable") {
    await saveSettings({
      enabled: true,
      time,
      timezone,
      weekday: weekday === undefined ? null : Number(weekday),
    });
    console.info("Backup schedule saved.");
    return;
  }
  if (!["tick", "run", "serve"].includes(command)) throw Error();
  clientEnv(process.env);
  await prepare(outputConfig());
  if (command !== "serve") {
    const result = await runTick(command === "run");
    console.info(result);
    if (result === "busy" && command === "run") process.exitCode = 1;
    return;
  }
  const stop = new AbortController();
  let running: Promise<void> | undefined;
  async function tick() {
    if (running || stop.signal.aborted) return;
    running = runTick(false, new Date(), stop.signal)
      .then((r) => {
        if (r !== "idle" && r !== "busy") console.info("Encrypted backup created", r);
      })
      .catch(() => console.error("Backup job failed. Check the status and storage configuration."));
    await running;
    running = undefined;
  }
  const cron = new Cron("* * * * *", { timezone: "UTC", protect: true }, tick);
  await new Promise<void>((resolve) => {
    const quit = () => {
      cron.stop();
      stop.abort();
      resolve();
    };
    process.once("SIGINT", quit);
    process.once("SIGTERM", quit);
    void tick();
  });
  await running;
}
try {
  await execute();
} catch {
  console.error(
    "Backup command failed. Check database, key, tools, storage and schedule. Expected enable HH:mm Zone [0-6], disable, status, health, tick, run or serve.",
  );
  process.exitCode = 1;
} finally {
  await db.end();
}
