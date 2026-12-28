import { SwitchServer } from "./connection";
import { currency, syncBuild } from "./finance";
import { useEffect, useState } from "react";
import { LockKeyhole, ShieldCheck, Download, HardDrive, FileKey2 } from "lucide-react";
import { Brand, Form, type User } from "./core";
import { backup, enter, erase, exists, lock } from "./local";
import { PrivacyLink } from "./privacy";
export function VaultGate({ done }: { done: (user: User) => void }) {
  const [mode, change] = useState<"wait" | "new" | "restore" | "existing" | "error">("wait");
  useEffect(() => {
    exists()
      .then((has) => change(has ? "existing" : "new"))
      .catch(() => change("error"));
  }, []);
  const create = mode === "new",
    restore = mode === "restore";
  const ready = create || restore || mode === "existing";
  return (
    <main className="device">
      <section className="card">
        <Brand />
        <div className="vault-mark">
          <ShieldCheck />
        </div>
        <h1>
          {create
            ? "Your private ledger"
            : restore
              ? "Restore a backup"
              : mode === "error"
                ? "Storage unavailable"
                : mode === "wait"
                  ? "Opening…"
                  : "Welcome back"}
        </h1>
        <p>
          {create
            ? "Create an encrypted vault on this device. Keep the passphrase safe. It cannot be recovered."
            : restore
              ? "Select your encrypted SpendMeld backup and enter its original passphrase."
              : mode === "error"
                ? "Unlock device storage and reopen SpendMeld."
                : syncBuild
                  ? "Only paired groups sync."
                  : "Your data stays on this device."}
        </p>
        {ready && (
          <Form
            key={mode}
            action={create ? "Create vault" : restore ? "Restore vault" : "Unlock vault"}
            submit={async (data) => {
              const pass = String(data.get("pass"));
              if (create && pass !== data.get("confirm")) throw Error("The passphrases must match.");
              const f = data.get("backup");
              done(
                await enter(
                  pass,
                  create ? String(data.get("name")) : undefined,
                  restore && f instanceof File ? f : undefined,
                ),
              );
            }}
          >
            {create && (
              <label>
                Your name
                <input name="name" required maxLength={40} />
              </label>
            )}
            {restore && (
              <label>
                Encrypted backup
                <input name="backup" type="file" required />
              </label>
            )}
            <label>
              Passphrase
              <input
                name="pass"
                type="password"
                minLength={12}
                maxLength={128}
                required
                placeholder="12 or more characters"
                autoComplete="off"
              />
            </label>
            {create && (
              <label>
                Confirm passphrase
                <input
                  name="confirm"
                  type="password"
                  minLength={12}
                  maxLength={128}
                  autoComplete="off"
                  required
                />
              </label>
            )}
          </Form>
        )}
        {(create || restore) && (
          <button type="button" className="link" onClick={() => change(create ? "restore" : "new")}>
            <FileKey2 />
            {create ? "Restore encrypted backup" : "Start with an empty vault"}
          </button>
        )}
        <SwitchServer />
        <PrivacyLink />
      </section>
    </main>
  );
}
export function DeviceSettings() {
  const [note, set] = useState("");
  return (
    <>
      <p>
        <HardDrive /> Offline vault · {currency}
      </p>
      {syncBuild && (
        <p>
          Backups exclude encrypted groups and keys. Erasing removes group access and pending changes.
        </p>
      )}
      <p>
        Back up before changing phones or clearing storage. Keep the passphrase separate. To restore,
        open SpendMeld on a device without a vault and choose Restore encrypted backup.
      </p>
      <div className="actions">
        <button type="button" onClick={() => backup().catch((e) => set(e.message))}>
          <Download />
          Encrypted backup
        </button>
        <button type="button" onClick={lock}>
          <LockKeyhole />
          Lock now
        </button>
      </div>
      {note && <p className="error">{note}</p>}
      <PrivacyLink />
      <details className="deletion">
        <summary>Erase this vault</summary>
        <p>
          This removes every local record. Previously saved reports and backup files remain wherever you
          saved them.
        </p>
        <Form
          action="Erase permanently"
          submit={async (d) => {
            if (confirm("Erase the entire vault from this device?")) await erase(String(d.get("pass")));
          }}
        >
          <label>
            Passphrase
            <input name="pass" type="password" required autoComplete="off" />
          </label>
        </Form>
      </details>
    </>
  );
}
export function useAutoLock() {
  useEffect(() => {
    let timer: number;
    let last = Date.now();
    const reset = () => {
      last = Date.now();
      clearTimeout(timer);
      timer = window.setTimeout(lock, 300000);
    };
    const visible = () => {
      if (document.hidden) {
        document.documentElement.classList.add("private-view");
        last = Date.now();
      } else {
        if (Date.now() - last >= 60000) lock();
        document.documentElement.classList.remove("private-view");
      }
    };
    reset();
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener("pagehide", lock);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", reset);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener("pagehide", lock);
      document.documentElement.classList.remove("private-view");
    };
  }, []);
}
