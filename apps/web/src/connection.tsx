import { HardDrive, ArrowLeft } from "lucide-react";
import { Brand, type User } from "./core";
import { mobile, syncBuild } from "./finance";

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
  return (
    <main className="device">
      <section className="card">
        <Brand />
        <HardDrive />
        <h1>{syncBuild ? "Private vault" : "Offline vault"}</h1>
        {syncBuild && (
          <p>Optional encrypted group sharing through your chosen relay. Personal records stay here.</p>
        )}
        <p>Open a local vault or restore an encrypted export.</p>
        <button type="button" className="primary" onClick={ready}>
          {syncBuild ? "Continue to vault" : "Continue offline"}
        </button>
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
export function Google(_props: { done: (u: User) => void }) {
  return (
    <div className="glogin">
      <button type="button" onClick={() => location.assign("/api/google/start")}>
        <b>G</b> Continue with Google
      </button>
    </div>
  );
}
