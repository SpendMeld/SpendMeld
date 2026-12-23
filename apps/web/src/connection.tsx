import { useState } from "react";
import { Cloud, HardDrive, ArrowLeft } from "lucide-react";
import { Brand, Form, api, type User } from "./core";
import { mobile, connect, server } from "./finance";

type StorageMode = { mode: "local" | "remote"; alternate: string | null };
function StorageSwitch({
  on,
  change,
  description,
}: {
  on: boolean;
  change?: (value: boolean) => void;
  description: string;
}) {
  return (
    <div className="storage-control">
      <div>
        <strong>Use remote database</strong>
        <small>{description}</small>
      </div>
      <button
        type="button"
        role="switch"
        aria-label="Use remote database"
        aria-checked={on}
        disabled={!change}
        onClick={() => change?.(!on)}
      >
        <span />
      </button>
    </div>
  );
}
export function WebStorage({ workspace }: { workspace: StorageMode }) {
  const remote = workspace.mode === "remote";
  const target = workspace.alternate;
  return (
    <StorageSwitch
      on={remote}
      description={
        (remote ? "Hosted PostgreSQL" : "Local PostgreSQL") +
        (target ? ` · Switch to ${new URL(target).host}` : " · No alternate site configured")
      }
      change={target ? () => location.assign(target) : undefined}
    />
  );
}
export function Choice({ ready }: { ready: () => void }) {
  const [remote, toggle] = useState(false);
  return (
    <main className="device">
      <section className="card">
        <Brand />
        <div className="vault-mark">{remote ? <Cloud /> : <HardDrive />}</div>
        <h1>Choose a workspace</h1>
        <p>
          {remote
            ? "Sign in to share expenses and see members. Server access is required for this ledger."
            : "Keep personal expenses on this device. Your encrypted ledger works offline and stays separate from online accounts."}
        </p>
        <StorageSwitch
          on={remote}
          change={toggle}
          description={remote ? "Connect to your SpendMeld API" : "Device storage · No internet needed"}
        />
        {remote ? (
          <Form
            action="Connect to server"
            submit={async (d) => {
              connect(String(d.get("server")).trim());
              ready();
            }}
          >
            <label>
              {import.meta.env.DEV ? "Development server" : "HTTPS server name or IP"}
              <input
                name="server"
                placeholder="https://money.example.com"
                autoCapitalize="none"
                autoCorrect="off"
                readOnly={import.meta.env.DEV}
                defaultValue={
                  import.meta.env.DEV ? location.origin : localStorage.getItem("server") || ""
                }
                required
              />
            </label>
            <small>
              {import.meta.env.DEV
                ? "Local preview uses the Vite proxy."
                : "Only use a host you trust. Database credentials stay on the server."}
            </small>
          </Form>
        ) : (
          <button className="primary continue-local" type="button" onClick={ready}>
            <HardDrive /> Continue offline
          </button>
        )}
      </section>
    </main>
  );
}
export function SwitchServer() {
  return mobile ? (
    <button type="button" className="link" onClick={() => location.reload()}>
      <ArrowLeft />
      Change workspace
    </button>
  ) : null;
}
const hex = (bytes: Uint8Array) => Array.from(bytes, (v) => v.toString(16).padStart(2, "0")).join("");
export function Google({ done }: { done: (u: User) => void }) {
  const [verifier, set] = useState(""),
    [error, fail] = useState("");
  async function start() {
    if (!mobile || import.meta.env.DEV) {
      location.assign("/api/google/start");
      return;
    }
    const random = hex(crypto.getRandomValues(new Uint8Array(32)));
    const challenge = hex(
      new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(random))),
    );
    const { Browser } = await import("@capacitor/browser");
    set(random);
    await Browser.open({ url: `${server}/api/google/start?device=${challenge}` });
  }
  return (
    <div className="glogin">
      <button
        type="button"
        onClick={() => start().catch(() => fail("Unable to open sign-in. Check your system browser."))}
      >
        <b>G</b> Continue with Google
      </button>
      {error && <p role="alert">{error}</p>}
      {verifier && (
        <Form
          action="Finish Google sign-in"
          submit={async (d) =>
            done(await api<User>("/google/mobile", { code: String(d.get("code")).trim(), verifier }))
          }
        >
          <label>
            One-time return code
            <input required name="code" autoComplete="off" autoCapitalize="none" spellCheck={false} />
          </label>
          <small>Copy the code from your browser into this app within two minutes.</small>
        </Form>
      )}
    </div>
  );
}
