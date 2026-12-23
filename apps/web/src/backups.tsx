import { useState, useEffect, useCallback, useRef } from "react";
import { DatabaseBackup, RefreshCw, ShieldCheck, Clock3 } from "lucide-react";
import { api } from "./core";

type Schedule = { enabled: boolean; time: string; timezone: string; weekday: number | null };
type Run = {
  id: string;
  scheduled: boolean;
  started: string;
  finished: string | null;
  status: "running" | "succeeded" | "failed";
  bytes: number | null;
  detail: string | null;
};
type Status = Schedule & {
  online: boolean;
  pending: boolean;
  keep: number | null;
  history: Run[];
  lastSuccess: string | null;
  cron: string;
};
const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const zones = [
  "Asia/Kolkata",
  "UTC",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Australia/Sydney",
];
const format = (text: string, zone: string) =>
  new Date(text).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: zone });
function pick(s: Status): Schedule {
  return { enabled: s.enabled, time: s.time, timezone: s.timezone, weekday: s.weekday };
}
function Settings() {
  const [edits, set] = useState<Schedule>();
  const [data, show] = useState<Status>();
  const draft = edits ?? (data && pick(data));
  const [problem, error] = useState("");
  const [message, tell] = useState("");
  const [busy, wait] = useState(false);
  const seq = useRef(0);
  const refresh = useCallback(async () => {
    const n = ++seq.current;
    try {
      const result = await api<Status>("/backups");
      if (n !== seq.current) return;
      show(result);
    } catch (e) {
      if (n === seq.current) error((e as Error).message);
    }
  }, []);
  const active = data?.pending || data?.history[0]?.status === "running";
  useEffect(() => {
    if (busy) return;
    void refresh();
    const timer = setInterval(
      () => {
        if (!document.hidden) void refresh();
      },
      active ? 5000 : 30000,
    );
    return () => {
      clearInterval(timer);
      seq.current++;
    };
  }, [refresh, active, busy]);
  function edit(fields: Partial<Schedule>) {
    if (!draft || !data) return;
    const next = { ...draft, ...fields };
    set(JSON.stringify(pick(data)) === JSON.stringify(next) ? undefined : next);
    tell("");
    error("");
  }
  async function update(run: boolean) {
    if (busy || !draft) return;
    wait(true);
    tell("");
    error("");
    try {
      if (!run && draft.enabled) {
        try {
          new Intl.DateTimeFormat("en", { timeZone: draft.timezone });
        } catch {
          throw Error("Choose a valid timezone such as Asia/Kolkata.");
        }
      }
      const result = await api<Status>(
        run ? "/backups/run" : "/backups",
        run ? {} : draft,
        run ? "POST" : "PUT",
      );
      show(result);
      if (!run) set(undefined);
      tell(run ? "" : result.enabled ? "Schedule saved." : "Automatic backups are off.");
    } catch (e) {
      error((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (!data || !draft) return <p role="status">{problem || "Loading backup settings…"}</p>;
  const changed = JSON.stringify(pick(data)) !== JSON.stringify(draft);
  return (
    <div className="backup-panel">
      <div className="storage-control">
        <div>
          <strong>Automatic backups</strong>
          <small>
            {changed ? "Unsaved changes" : data.enabled ? "Schedule active" : "Schedule off"}
          </small>
        </div>
        <button
          type="button"
          role="switch"
          aria-label="Automatic backups"
          aria-checked={draft.enabled}
          disabled={busy}
          onClick={() => edit(draft.enabled ? { ...pick(data), enabled: false } : { enabled: true })}
        >
          <span />
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void update(false);
        }}
      >
        {draft.enabled && (
          <>
            <div className="backup-grid">
              <label>
                Repeat
                <select
                  value={draft.weekday ?? "daily"}
                  onChange={(e) =>
                    edit({ weekday: e.target.value === "daily" ? null : Number(e.target.value) })
                  }
                >
                  <option value="daily">Every day</option>
                  {days.map((day, i) => (
                    <option key={day} value={i}>
                      Every {day}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Backup time
                <input
                  type="time"
                  value={draft.time}
                  step={60}
                  required
                  onChange={(e) => edit({ time: e.target.value })}
                />
              </label>
            </div>
            <label>
              Timezone
              <input
                list="backup-zones"
                value={draft.timezone}
                required
                maxLength={80}
                autoComplete="off"
                onChange={(e) => edit({ timezone: e.target.value })}
              />
              <datalist id="backup-zones">
                {zones.map((z) => (
                  <option key={z} value={z} />
                ))}
              </datalist>
            </label>
            {!changed && (
              <small className="backup-line">
                <Clock3 />
                Cron <code>{data.cron}</code>
              </small>
            )}
          </>
        )}
        {changed && (
          <div className="actions wrap">
            <button type="submit" className="primary" disabled={busy}>
              {draft.enabled ? "Save schedule" : "Disable schedule"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                set(undefined);
                error("");
              }}
            >
              Cancel changes
            </button>
          </div>
        )}
      </form>
      <small className="backup-line">
        <ShieldCheck />
        Encrypted on the server{data.keep ? ` · Keeping ${data.keep} copies` : ""}
      </small>
      <small>
        Includes all members of this workspace. Device vaults and local card references stay on their
        devices.
      </small>
      <div className="line wrap">
        <strong className={data.online ? "worker-ok" : "worker-down"}>
          {data.online ? "Worker online" : "Waiting for worker"}
        </strong>
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => {
            error("");
            void refresh();
          }}
        >
          <RefreshCw />
          Refresh status
        </button>
      </div>
      {!data.online && <small>Start the backup worker on the server to run this schedule.</small>}
      <button type="button" disabled={busy || active || !data.online} onClick={() => void update(true)}>
        <DatabaseBackup />
        {data.pending ? "Queued" : active ? "Backing up…" : "Back up now"}
      </button>
      {data.pending && (
        <small role="status">Backup requested. The worker checks the queue each minute.</small>
      )}
      {message && <small role="status">{message}</small>}
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <small>
        Last success · {data.lastSuccess ? format(data.lastSuccess, data.timezone) : "No backups yet"}
      </small>
      {data.history.length > 0 && (
        <div>
          <strong>Recent runs</strong>
          <small className="run-zone">{data.timezone}</small>
          {data.history.slice(0, 5).map((r) => (
            <div key={r.id} className="backup-run">
              <div className="line wrap">
                <span>{r.scheduled ? "Scheduled" : "Manual"}</span>
                <b
                  className={
                    r.status === "failed" ? "worker-down" : r.status === "succeeded" ? "worker-ok" : ""
                  }
                >
                  {r.status}
                </b>
              </div>
              <small>
                {format(r.started, data.timezone)}
                {r.bytes ? ` · ${(r.bytes / 1024).toFixed(1)} KB` : ""}
              </small>
              {r.detail && <small className="worker-down">{r.detail}</small>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
export function BackupPanel() {
  const [open, toggle] = useState(false);
  return (
    <details className="backup-box" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>
        <DatabaseBackup /> Database backups
      </summary>
      {open && <Settings />}
    </details>
  );
}
