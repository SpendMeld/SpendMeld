import { useState, useRef, useEffect } from "react";
import { LockKeyhole, RefreshCw } from "lucide-react";
import { currency } from "./finance";
import { Form, Modal } from "./core";
import { groupSnapshot, saveGroupSnapshot } from "./local";
import { paintPayment } from "./paymentQr";

type Person = { uid: string; name: string; active: boolean; net: number; balance: string };
type Entry = {
  id: string;
  version: string;
  actor: string;
  title: string;
  cash: string;
  decimal: string;
  day: string;
  status: string;
  to?: string;
};
type Room = {
  gid: string;
  status: string;
  pending: number;
  conflicts: number;
  check?: string;
  admin: boolean;
  candidate?: Person;
  invite?: string;
  title: string;
  currency: string;
  members: Person[];
  entries: Entry[];
};
type View = {
  provider?: string;
  canPrepare?: boolean;
  destination?: string;
  awaitingMove?: boolean;
  me: string;
  status: string;
  rooms: Room[];
};
type Run = (input: string) => Promise<string>;
declare global {
  interface Window {
    spendMeldSync?: (
      url: string,
      key: string,
      state: string | undefined,
      save: (snapshot: string) => Promise<void>,
      render: (view: string) => void,
    ) => Run;
  }
}
type Prompt = { title: string; op: string; room?: Room; person?: Person; bill?: Entry; hint?: string };
function Invitation({ code }: { code: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [note, set] = useState("");
  useEffect(() => {
    if (canvas.current)
      paintPayment(canvas.current, code).catch(() =>
        set("QR unavailable. Copy the invitation instead."),
      );
  }, [code]);
  async function share(copy: boolean) {
    try {
      if (copy) {
        await navigator.clipboard.writeText(code);
        set("Invitation copied");
      } else await navigator.share({ text: code });
    } catch {
      set("Select the invitation and copy it manually.");
    }
  }
  return (
    <div className="sync-invite">
      <p>Private invitation · Single use · 24 hours</p>
      <canvas aria-label="Group invitation QR" ref={canvas} />
      <label>
        Invitation
        <input readOnly value={code} onFocus={(e) => e.target.select()} />
      </label>
      <div className="actions">
        <button type="button" onClick={() => share(true)}>
          Copy invite
        </button>
        {typeof navigator.share === "function" && (
          <button type="button" onClick={() => share(false)}>
            Share
          </button>
        )}
      </div>
      <small role="status">{note}</small>
    </div>
  );
}
export function CloudGroups({ name }: { name: string }) {
  const [open, show] = useState(false);
  return (
    <section className="card sync">
      <div className="line wrap">
        <h3>
          <LockKeyhole /> Encrypted groups
        </h3>
        <button type="button" onClick={() => show(!open)}>
          {open ? "Close groups" : "Open groups"}
        </button>
      </div>
      <p>
        Preview · Use test data. Pair with friends through your chosen relay. Only paired groups sync
        while this panel is open. Backups exclude group keys and history.
      </p>
      {open && <Panel name={name} />}
    </section>
  );
}
function Panel({ name }: { name: string }) {
  const [view, render] = useState<View>({ me: "", status: "Opening…", rooms: [] });
  const [error, warn] = useState("");
  const [prompt, ask] = useState<Prompt>();
  const run = useRef<Run | undefined>(undefined);
  useEffect(() => {
    let active = true;
    try {
      const open = window.spendMeldSync;
      if (!open) throw Error();
      run.current = open(
        import.meta.env.VITE_SYNC_URL || import.meta.env.VITE_SUPABASE_URL,
        import.meta.env.VITE_SYNC_URL ? "" : import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        groupSnapshot(),
        saveGroupSnapshot,
        (v) => {
          if (active) render(JSON.parse(v));
        },
      );
    } catch {
      warn("Unable to open sync. Check this build and the original project.");
    }
    return () => {
      active = false;
      void run.current?.('{"op":"close"}');
      run.current = undefined;
    };
  }, []);
  async function send(input: object) {
    warn("");
    if (!run.current) throw Error("Sync unavailable.");
    const message = await run.current(JSON.stringify(input));
    if (message) throw Error(message);
  }
  function execute(op: string, room?: Room) {
    send({ op, gid: room?.gid }).catch((e) => warn(e.message));
  }
  async function submit(data: FormData) {
    if (!prompt) return;
    const { op, room, person, bill } = prompt;
    await send({
      op,
      currency,
      gid: room?.gid,
      member: person?.uid,
      check: room?.check,
      to: person?.uid,
      target: bill?.id,
      base: bill?.version,
      ...Object.fromEntries(data),
    });
    ask(undefined);
  }
  if (view.awaitingMove)
    return (
      <div className="notice">
        <strong>Switch encrypted groups to {view.destination}?</strong>
        <p>
          Confirm only after your operator has finished copying the groups. This keeps your existing
          device identity and history.
        </p>
        <button type="button" onClick={() => execute("activate")}>
          Switch relay
        </button>
        {error && <p role="alert">{error}</p>}
      </div>
    );
  const op = prompt?.op;
  return (
    <>
      <div className="line wrap">
        <strong role="status">
          {view.provider} · {view.status}
        </strong>
        <button type="button" onClick={() => execute("refresh")}>
          <RefreshCw /> Sync now
        </button>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="actions">
        <button
          type="button"
          className="primary"
          onClick={() =>
            ask({ op: "create", title: "Create group", hint: `New encrypted group in ${currency}` })
          }
        >
          Create group
        </button>
        <button
          type="button"
          onClick={() =>
            ask({
              op: "join",
              title: "Join group",
              hint: "Scan with a camera or paste an invitation from your friend.",
            })
          }
        >
          Join group
        </button>
      </div>
      {view.rooms.map((room) => {
        if (room.status !== "active")
          return (
            <p key={room.gid}>
              {room.status === "waiting"
                ? `Waiting for approval · Compare ${room.check} with the owner.`
                : "Access ended. Ask for a new invitation."}
            </p>
          );
        const members = room.members;
        const mine = members.find((m) => m.uid === view.me);
        const who = (uid: string) => members.find((m) => m.uid === uid)?.name;
        const count = members.filter((m) => m.active).length;
        const request = room.candidate;
        return (
          <article key={room.gid}>
            <div className="line wrap">
              <h3>
                {room.title} · {room.currency}
              </h3>
              <small>
                {count} members · {room.pending} pending
              </small>
            </div>
            {room.conflicts > 0 && (
              <p role="alert">{room.conflicts} ignored changes. Compare your activity.</p>
            )}
            <div className="actions">
              {count > 1 && (
                <button
                  type="button"
                  className="primary"
                  onClick={() =>
                    ask({
                      op: "bill",
                      room,
                      title: "Add expense",
                      hint: "Paid by you. Split equally across all active members.",
                    })
                  }
                >
                  Add expense
                </button>
              )}
              {room.admin &&
                (room.invite ? (
                  <button type="button" onClick={() => execute("cancel", room)}>
                    Cancel invite
                  </button>
                ) : (
                  <button type="button" onClick={() => execute("invite", room)}>
                    Invite
                  </button>
                ))}
            </div>
            {request ? (
              <div className="notice">
                <p>
                  {request.name} wants to join. Verify <strong>{room.check}</strong> with them directly.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    ask({
                      op: "approve",
                      room,
                      person: request,
                      title: "Approve member",
                      hint:
                        "Confirm " +
                        request.name +
                        " sees " +
                        room.check +
                        ". They will see all group history.",
                    })
                  }
                >
                  Codes match
                </button>
              </div>
            ) : (
              room.invite && <Invitation key={room.invite} code={room.invite} />
            )}
            {members.map((m) => (
              <div className="line wrap" key={m.uid}>
                <div>
                  <strong>
                    {m.name}
                    {m.uid === view.me ? " (you)" : ""}
                    {m.active ? "" : " · left"}
                  </strong>
                  <p>{m.net === 0 ? "Settled" : (m.net > 0 ? "Gets back " : "Owes ") + m.balance}</p>
                </div>
                {m.active && m.uid !== view.me && (
                  <div className="actions">
                    {m.net > 0 && mine && mine.net < 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          ask({
                            op: "pay",
                            room,
                            person: m,
                            title: "Record repayment",
                            hint:
                              "Only record money already sent to " +
                              m.name +
                              ". Receipt must be confirmed.",
                          })
                        }
                      >
                        Record repayment
                      </button>
                    )}
                    {room.admin && (
                      <button
                        type="button"
                        onClick={() =>
                          ask({
                            op: "remove",
                            room,
                            person: m,
                            title: "Remove member",
                            hint:
                              "Settle first. " +
                              m.name +
                              " keeps past copies and loses access to future updates.",
                          })
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
            {room.entries.map((bill) => (
              <div className="line wrap" key={bill.id}>
                <div>
                  <strong>
                    {bill.title} · {bill.cash}
                  </strong>
                  <p>
                    {bill.day} · {who(bill.actor)} {bill.to && `→ ${who(bill.to)}`} · {bill.status}
                  </p>
                </div>
                <div className="actions">
                  {bill.status === "posted" && bill.actor === view.me && (
                    <>
                      <button
                        type="button"
                        onClick={() => ask({ op: "edit", room, bill, title: "Edit expense" })}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          ask({
                            op: "void",
                            room,
                            bill,
                            title: "Void expense",
                            hint: "A correction will remain in the history.",
                          })
                        }
                      >
                        Void
                      </button>
                    </>
                  )}
                  {bill.status === "pending" && bill.to === view.me && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          ask({
                            op: "accept",
                            room,
                            bill,
                            title: "Confirm receipt",
                            hint: `Confirm only if you received ${bill.cash}.`,
                          })
                        }
                      >
                        Confirm receipt
                      </button>
                      <button
                        type="button"
                        onClick={() => ask({ op: "reject", room, bill, title: "Decline repayment" })}
                      >
                        Decline
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </article>
        );
      })}
      {view.canPrepare && (
        <details>
          <summary>Move to a self-hosted relay</summary>
          <p>
            {view.destination
              ? `Prepared for ${view.destination}. Keep this vault until your operator finishes the move.`
              : "Only use this when your group operator is migrating all groups."}
          </p>
          <button
            type="button"
            onClick={() =>
              ask({
                op: "prepare",
                title: "Prepare this device",
                hint: "Use the exact HTTPS address provided by your operator. All your paired groups will move together.",
              })
            }
          >
            Prepare this device
          </button>
        </details>
      )}
      {prompt && (
        <Modal title={prompt.title} close={() => ask(undefined)}>
          <Form submit={submit} action={prompt.title}>
            {prompt.hint && <p>{prompt.hint}</p>}
            {op === "prepare" && (
              <label>
                New HTTPS relay URL
                <input type="url" name="url" required maxLength={255} defaultValue={view.destination} />
              </label>
            )}
            {(op === "join" || op === "create") && (
              <label>
                Your display name
                <input required name="name" maxLength={40} defaultValue={name} />
              </label>
            )}
            {op === "create" && (
              <label>
                Group name
                <input required name="title" maxLength={64} />
              </label>
            )}
            {op === "join" && (
              <label>
                Paste invitation
                <input required autoComplete="off" name="code" maxLength={280} />
              </label>
            )}
            {(op === "bill" || op === "edit") && (
              <label>
                Expense
                <input required name="title" maxLength={80} defaultValue={prompt.bill?.title} />
              </label>
            )}
            {(op === "bill" || op === "edit" || op === "pay") && (
              <label>
                Amount · {prompt.room?.currency}
                <input name="amount" required inputMode="decimal" defaultValue={prompt.bill?.decimal} />
              </label>
            )}
          </Form>
        </Modal>
      )}
    </>
  );
}
