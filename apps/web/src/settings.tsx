import { LockKeyhole, PencilLine } from "lucide-react";
import { useState } from "react";
import { api, Form, type User } from "./core";
import { offline } from "./finance";
import { editVault } from "./local";

export function ProfileSettings({
  user,
  rename,
  relock,
}: {
  user: User;
  rename: (name: string) => void;
  relock: () => void;
}) {
  const [draft, change] = useState(user.name);
  const [status, set] = useState("");
  const [revision, clear] = useState(0);
  return (
    <>
      <details className="profile-edit">
        <summary>
          <PencilLine aria-hidden="true" /> Edit display name
        </summary>
        <div className="profile-sample">
          <span aria-hidden="true">{[...draft.trim()][0]?.toUpperCase() || "?"}</span>
          <div>
            <strong>{draft.trim() || "Your name"}</strong>
            <small>Shown on new shared bills</small>
          </div>
        </div>
        <Form
          action="Save name"
          submit={async (d) => {
            const name = String(d.get("name")).trim();
            if (!name) throw Error("Enter a display name.");
            if (offline) await editVault(name);
            else await api("/account/profile", { name });
            change(name);
            rename(name);
            set("Display name saved.");
          }}
        >
          <label>
            Display name
            <input
              name="name"
              value={draft}
              autoComplete="name"
              onChange={(e) => {
                change(e.target.value);
                set("");
              }}
              maxLength={40}
              required
            />
          </label>
        </Form>
      </details>
      <h3>
        <LockKeyhole /> Security
      </h3>
      {[false, true].map((card) => (
        <details key={String(card)}>
          <summary>
            {card
              ? "Change card password"
              : offline
                ? "Change vault passphrase"
                : "Change account password"}
          </summary>
          <p>
            {card
              ? "This changes only the card locker in this browser."
              : offline
                ? "After saving, unlock again. Older backups still require their original passphrase."
                : "For email sign-in. Changing this password ends other sessions. Google and phone sign-in use their own providers."}
          </p>
          <Form
            key={revision}
            action="Update password"
            submit={async (d) => {
              set("");
              const current = String(d.get("current")),
                next = String(d.get("next"));
              if (next.trim().length < 12 || next === current)
                throw Error("Choose a different password with at least 12 characters.");
              if (next !== d.get("confirm")) throw Error("Passwords do not match.");
              if (card) {
                await (await import("./payments")).changeCardPassword(user.id, current, next);
                relock();
              } else if (offline) await editVault(undefined, { current, next });
              else await api("/account/password", { current, next });
              clear((v) => v + 1);
              set(card ? "Card password changed." : "Password changed.");
            }}
          >
            {(
              [
                ["current", "Current password"],
                ["next", "New password"],
                ["confirm", "Confirm new password"],
              ] as const
            ).map(([name, title]) => (
              <label key={name}>
                {title}
                <input
                  name={name}
                  type="password"
                  autoComplete={name === "current" ? "current-password" : "new-password"}
                  minLength={12}
                  maxLength={128}
                  required
                />
              </label>
            ))}
          </Form>
        </details>
      ))}
      {status && <p role="status">{status}</p>}
    </>
  );
}
