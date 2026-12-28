import { Converter, type ConvertedBill, tripLimit, tripName, TripBudget } from "./travel";
import { factor } from "./finance";
import { currency, unit } from "./finance";
import { CloudGroups } from "./cloudGroups";
import { offline, syncBuild } from "./finance";
import { useState } from "react";
import { Users, Plus, ArrowRight, ArrowLeft, Ticket, Copy } from "lucide-react";
import {
  api,
  money,
  Modal,
  Form,
  Pager,
  minor,
  useRead,
  type Detail,
  type Group,
  type User,
} from "./core";
import { saveFile } from "./native";
import { EntryForm } from "./forms";
export function Groups({
  travel = false,
  groups,
  user,
  version,
  refresh,
}: {
  travel?: boolean;
  groups: Group[];
  user: User;
  version: number;
  refresh: () => void;
}) {
  const [converted, preview] = useState<ConvertedBill>();
  const visible = travel ? groups.filter((g) => tripLimit(g.name)) : groups;
  const inbox = useRead<{ id: string; name: string; sender: string; currency: string }[]>(
    offline || travel ? "" : "/groups/inbox",
    version,
  );
  const [sent, notice] = useState(false);
  const [inviteCopied, markCopied] = useState(false);
  const [gid, select] = useState(""),
    [modal, show] = useState(""),
    [offset, page] = useState(0);
  const [code, invite] = useState(""),
    [error, fail] = useState(""),
    [copied, copy] = useState(false);
  const [pay, setPay] = useState({ from: "", to: "", amount: 0, requestId: "" });
  const root = `/groups/${gid}`;
  const { data, error: issue } = useRead<Detail>(gid ? `${root}?offset=${offset}` : "", version);
  const group = groups.find((g) => g.id === gid);
  const limit = group && tripLimit(group.name);
  const invitation = `Join “${group?.name}” on SpendMeld. Sign in at ${location.origin}, choose ${currency}, open Split bills → Join and enter ${code}. Valid once for 24 hours.`;
  const close = () => {
    show("");
    preview(undefined);
    notice(false);
    invite("");
    markCopied(false);
    copy(false);
  };
  const done = () => {
    close();
    page(0);
    refresh();
  };
  const name = (id: string) =>
    id === user.id
      ? "You"
      : `${data?.members.find((m) => m.uid === id)?.name ?? "Member"} · ${id.slice(0, 6)}`;
  async function exportBalances() {
    if (!data || !group) return;
    const quoteCsv = (s: string) => `"${/^[\s=+@-]/.test(s) ? "'" : ""}${s.replaceAll('"', '""')}"`;
    const csv = [
      "Group,Member,Member ID,Currency,Net balance",
      ...data.members.map((m) =>
        [quoteCsv(group.name), quoteCsv(m.name), m.uid, currency, (m.net / factor()).toFixed(2)].join(
          ",",
        ),
      ),
    ].join("\r\n");
    await saveFile(
      new TextEncoder().encode(`\uFEFF${csv}`),
      `SpendMeld-balances-${currency}.csv`,
      "text/csv",
    );
  }
  async function change(path: string, body: unknown, method = "POST") {
    fail("");
    try {
      await api(path, body, method);
      done();
    } catch (e) {
      fail((e as Error).message);
    }
  }
  return (
    <>
      {(error || issue) && (
        <p className="error" role="alert">
          {error || issue}
        </p>
      )}
      {!gid ? (
        <>
          {syncBuild && !travel && <CloudGroups name={user.name} />}
          <div className="line wrap">
            <p>
              {travel
                ? `Set a shared budget in ${currency}. Record purchases abroad and settle in your ledger currency.`
                : offline
                  ? syncBuild
                    ? "New group creates a separate local group on this device."
                    : "Offline groups stay on this device. Create a group on a shared SpendMeld server to invite friends."
                  : "Split expenses and confirm repayments."}
            </p>
            <div className="actions">
              {!offline && (
                <button type="button" onClick={() => show("Join group")}>
                  <Ticket />
                  Join
                </button>
              )}
              <button
                type="button"
                className="primary"
                onClick={() => show(travel ? "New trip" : "Create group")}
              >
                <Plus />
                {travel ? "New trip" : "New group"}
              </button>
            </div>
          </div>
          {inbox.error && <p className="error">{inbox.error}</p>}
          {inbox.data?.map((i) => (
            <section className="card" key={i.id}>
              <h3>
                {i.sender} invited you to {i.name} · {i.currency}
              </h3>
              {currency !== i.currency ? (
                <p>Switch to {i.currency} to accept.</p>
              ) : (
                <button type="button" onClick={() => change(`/groups/${i.id}/reply`, { accept: true })}>
                  Accept invitation
                </button>
              )}
              <button type="button" onClick={() => change(`/groups/${i.id}/reply`, { accept: false })}>
                Decline
              </button>
            </section>
          ))}
          <div className="grid">
            {visible.map((g) => (
              <button
                key={g.id}
                type="button"
                className="card group"
                onClick={() => {
                  select(g.id);
                  page(0);
                  fail("");
                }}
              >
                <i>
                  <Users />
                </i>
                <h2>
                  {g.name}
                  {g.archived ? " · Archived" : ""}
                </h2>
                <p>{g.size} members</p>
                <strong className={g.net < 0 ? "negative" : "positive"}>
                  {g.net === 0
                    ? "Settled up"
                    : g.net > 0
                      ? `You get ${money(g.net)}`
                      : `You owe ${money(-g.net)}`}
                </strong>
                <ArrowRight />
              </button>
            ))}
          </div>
          {!visible.length && (
            <div className="empty">
              {travel
                ? "No trips in this ledger yet. Create your first trip or join with a code."
                : "Create a group for your home or trip."}
            </div>
          )}
        </>
      ) : (
        <>
          <button
            type="button"
            className="link"
            onClick={() => {
              select("");
              fail("");
            }}
          >
            <ArrowLeft />
            {travel ? "All trips" : "All groups"}
          </button>
          {data && group ? (
            <>
              <div className="line wrap">
                <h2>{group.name}</h2>
                <div className="actions">
                  {!offline && group.owner === user.id && (
                    <button
                      type="button"
                      onClick={() => change(`${root}/archive`, { archived: !group.archived })}
                    >
                      {group.archived ? "Reopen" : "Archive"}
                    </button>
                  )}
                  {!group.archived && (
                    <>
                      {offline ? (
                        <button type="button" onClick={() => show("Add person")}>
                          Add person
                        </button>
                      ) : (
                        group.owner === user.id && (
                          <button type="button" onClick={() => show("Invite member")}>
                            Invite
                          </button>
                        )
                      )}
                      {limit && (
                        <button type="button" onClick={() => show("Convert and split")}>
                          Convert and split
                        </button>
                      )}
                      <button type="button" className="primary" onClick={() => show("Split expense")}>
                        <Plus />
                        Split expense
                      </button>
                    </>
                  )}
                </div>
              </div>
              {limit && <TripBudget root={root} first={data} offset={offset} limit={limit} />}
              <div className="two">
                <section className="card">
                  <div className="line wrap">
                    <h3>Balances</h3>
                    <button type="button" onClick={() => exportBalances().catch((e) => fail(e.message))}>
                      Export balances
                    </button>
                  </div>
                  {data.members.map((m) => (
                    <div className="row" key={m.uid}>
                      <span>{name(m.uid)}</span>
                      <b className={m.net < 0 ? "negative" : "positive"}>{money(m.net)}</b>
                    </div>
                  ))}
                  <p>Positive balances are owed money.</p>
                </section>
                <section className="card">
                  <h3>Suggested payments</h3>
                  {!data.transfers.length && <p>Everyone is settled up.</p>}
                  {data.transfers.map((t) => (
                    <div className="row wrap" key={t.from + t.to}>
                      <span>
                        {name(t.from)} → {name(t.to)}
                      </span>
                      <b>{money(t.amount)}</b>
                      {(offline || t.from === user.id) && (
                        <button
                          type="button"
                          onClick={() => {
                            setPay({ ...t, requestId: crypto.randomUUID() });
                            show("Record payment");
                          }}
                        >
                          Settle up
                        </button>
                      )}
                    </div>
                  ))}
                </section>
              </div>
              <section className="card">
                <h3>Group activity</h3>
                {!data.entries.length && <p>Shared expenses and payments will appear here.</p>}
                {data.entries.map((e) => (
                  <div key={e.id} className="row wrap">
                    <details>
                      <summary>
                        {e.title} · {money(e.amount)} <small>{e.state}</small>
                      </summary>
                      <p>
                        {e.day} · {e.contributions ? "Recorded by" : "Paid by"} {name(e.payer)} ·{" "}
                        {e.method}
                      </p>
                      {e.contributions?.map((c) => (
                        <p key={c.uid}>
                          {name(c.uid)} paid {money(c.amount)}
                        </p>
                      ))}
                      {e.contributions && <b>Shares</b>}
                      {e.parts.map((p) => (
                        <p key={p.uid}>
                          {name(p.uid)} · {money(p.amount)}
                        </p>
                      ))}
                    </details>
                    {e.kind === "expense" &&
                      e.state === "posted" &&
                      !group.archived &&
                      (offline || e.payer === user.id) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (confirm("Void this bill and reverse its balances?"))
                              void change(`/entries/${e.id}`, {}, "DELETE");
                          }}
                        >
                          Void
                        </button>
                      )}
                    {e.state === "pending" && (e.parts[0].uid === user.id || e.payer === user.id) && (
                      <div className="actions">
                        <button
                          type="button"
                          onClick={() => change(`${root}/decision`, { entry: e.id, accept: false })}
                        >
                          {e.payer === user.id ? "Cancel" : "Reject"}
                        </button>
                        {e.payer !== user.id && (
                          <button
                            type="button"
                            className="primary"
                            onClick={() => {
                              if (
                                confirm(`Confirm you received ${money(e.amount)} from ${name(e.payer)}?`)
                              )
                                void change(`${root}/decision`, { entry: e.id, accept: true });
                            }}
                          >
                            Confirm receipt
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
                <Pager offset={offset} set={page} more={data.more} />
              </section>
            </>
          ) : (
            !issue && <p>Loading group…</p>
          )}
        </>
      )}
      {modal && (
        <Modal title={modal} close={close}>
          {modal === "Add person" && (
            <Form
              action="Add person"
              submit={async (d) => {
                await api(`${root}/member`, { name: d.get("name") });
                done();
              }}
            >
              <label>
                Person’s name
                <input name="name" maxLength={40} required />
              </label>
            </Form>
          )}
          {modal === "Convert and split" && (
            <Converter
              review={(v) => {
                preview(v);
                show("Split expense");
              }}
            />
          )}
          {(modal === "Create group" || modal === "New trip") && (
            <Form
              action={travel ? "Create trip" : "Create group"}
              submit={async (d) => {
                select(
                  (
                    await api<Group>("/groups", {
                      name: travel ? tripName(d) : d.get("name"),
                      method: d.get("method"),
                    })
                  ).id,
                );
                done();
              }}
            >
              <label>
                {travel ? "Destination or trip name" : "Group name"}
                <input required maxLength={travel ? 32 : 90} name="name" />
              </label>
              {travel && (
                <label>
                  Group budget ({currency})<input name="budget" inputMode="decimal" required />
                  <small>This budget appears in the shared group name.</small>
                </label>
              )}
              <label>
                Default split method
                <select name="method">
                  <option value="equal">Equal</option>
                  <option value="percent">Percentages</option>
                  <option value="shares">Weighted shares</option>
                  <option value="exact">Exact amounts</option>
                  <option value="adjustment">Equal plus extras</option>
                </select>
              </label>
            </Form>
          )}
          {modal === "Join group" && (
            <Form
              action="Join group"
              submit={async (d) => {
                select((await api<Group>("/groups/join", { code: String(d.get("code")).trim() })).id);
                done();
              }}
            >
              <label>
                Invite code
                <input required name="code" />
              </label>
            </Form>
          )}
          {modal === "Invite member" && (
            <>
              <Form
                action="Send invitation"
                submit={async (d) => {
                  const contact = String(d.get("contact")).trim();
                  await api(
                    `${root}/ask`,
                    contact.startsWith("+")
                      ? { phone: contact.replace(/[ ()-]/g, "") }
                      : { email: contact },
                  );
                  notice(true);
                }}
              >
                <label>
                  Registered email or phone with country code
                  <input name="contact" type="text" maxLength={254} autoCapitalize="none" required />
                </label>
                <small>
                  Invitations appear inside SpendMeld for seven days. No email or SMS is sent.
                </small>
                {sent && (
                  <p role="status">If eligible, the account will see your invitation in Split bills.</p>
                )}
              </Form>
              <p>
                Anyone with this single-use code can see the group’s full history. It expires in 24
                hours. A new code replaces the previous one.
              </p>
              <Form
                action="Generate code"
                submit={async () => {
                  invite((await api<{ code: string }>(`${root}/invite`, {})).code);
                  copy(false);
                  markCopied(false);
                }}
              >
                {code && (
                  <>
                    <label>
                      Share privately
                      <input readOnly value={code} onFocus={(e) => e.target.select()} />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        navigator.clipboard
                          .writeText(code)
                          .then(() => copy(true))
                          .catch(() => copy(false))
                      }
                    >
                      <Copy />
                      {copied ? "Copied" : "Copy code"}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          if (navigator.share) await navigator.share({ text: invitation });
                          else {
                            await navigator.clipboard.writeText(invitation);
                            markCopied(true);
                          }
                        } catch (e) {
                          if ((e as Error).name !== "AbortError")
                            fail("Copy the code and send it privately.");
                        }
                      }}
                    >
                      {typeof navigator.share === "function"
                        ? "Share invitation"
                        : inviteCopied
                          ? "Invitation copied"
                          : "Copy invitation"}
                    </button>
                    <small>
                      Send privately using WhatsApp or Messages. The invitation includes the server
                      address, currency and code.
                    </small>
                  </>
                )}
              </Form>
              <button
                type="button"
                className="link"
                onClick={() => change(`${root}/invite`, {}, "DELETE")}
              >
                Revoke active code
              </button>
            </>
          )}
          {modal === "Split expense" && data && (
            <EntryForm
              group={gid}
              initial={converted}
              defaultMethod={group?.default_method}
              me={user.id}
              detail={data}
              month=""
              done={done}
            />
          )}
          {modal === "Record payment" && (
            <Form
              action={offline ? "Record payment" : "Request confirmation"}
              submit={async (d) => {
                await api(`${root}/pay`, {
                  ...pay,
                  amount: minor(String(d.get("amount"))),
                  from: offline ? pay.from : undefined,
                });
                done();
              }}
            >
              <p>
                {offline
                  ? `Record a completed payment from ${name(pay.from)} to ${name(pay.to)}. This updates balances immediately.`
                  : `Record a payment to ${name(pay.to)}. Balances change after they confirm receipt.`}
              </p>
              <label>
                Paid ({unit()})
                <input inputMode="decimal" required name="amount" defaultValue={pay.amount / factor()} />
              </label>
            </Form>
          )}
        </Modal>
      )}
    </>
  );
}
