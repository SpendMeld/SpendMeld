import { Router } from "express";
import { z } from "zod";
import { db } from "../db.js";
import { Problem } from "../money.js";
import { limit } from "../tokens.js";
import { saveSettings, status } from "./settings.js";

// A fixed account UUID is independent of mutable display names and recycled
// email addresses. No first-user escalation or client-supplied role.
const admin = process.env.BACKUP_ADMIN_ID
  ? z.uuid().parse(process.env.BACKUP_ADMIN_ID).toLowerCase()
  : undefined;
export const canManageBackups = (id: string) => !!admin && id === admin;
export const backups = Router();
backups.use((_req, res, next) => {
  if (!canManageBackups(res.locals.user.id)) throw new Problem(403, "Backup administrator required.");
  next();
});
backups.get("/", async (_req, res) => res.json(await status()));
backups.put("/", async (req, res) => {
  await limit("backup-policy", 30, 600);
  await saveSettings(req.body);
  res.json(await status());
});
backups.post("/run", async (req, res) => {
  z.strictObject({}).parse(req.body);
  await limit("backup-manual", 6, 3600);
  const queued = await db.query(
    "UPDATE backup_settings SET requested_at=now() WHERE worker_seen>now()-interval '3 minutes' AND requested_at IS NULL AND NOT EXISTS(SELECT 1 FROM backup_runs WHERE status='running') RETURNING requested_at",
  );
  if (!queued.rowCount)
    throw new Problem(409, "Check the worker or wait for the pending backup to finish.");
  res.status(202).json(await status());
});
