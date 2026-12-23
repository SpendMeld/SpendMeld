-- One operator policy per Outlay database. These operational rows are omitted
-- from logical backups so a restore starts with scheduling disabled.
CREATE TABLE backup_settings (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false,
  run_at text NOT NULL DEFAULT '02:00' CHECK (run_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  timezone text NOT NULL DEFAULT 'Asia/Kolkata' CHECK (length(timezone) BETWEEN 1 AND 80),
  weekday smallint CHECK (weekday BETWEEN 0 AND 6),
  changed_at timestamptz NOT NULL DEFAULT now(),
  requested_at timestamptz,
  worker_seen timestamptz,
  keep_count integer CHECK (keep_count BETWEEN 1 AND 3650)
);
INSERT INTO backup_settings DEFAULT VALUES;
CREATE TABLE backup_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scheduled_for date,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  status text NOT NULL CHECK (status IN ('running','succeeded','failed')),
  archive text,
  bytes bigint CHECK (bytes > 0),
  checksum text CHECK (checksum ~ '^[a-f0-9]{64}$'),
  detail text
);
CREATE INDEX backup_recent ON backup_runs(started_at DESC);
CREATE UNIQUE INDEX backup_once_per_day ON backup_runs(scheduled_for)
 WHERE scheduled_for IS NOT NULL AND status='succeeded';
