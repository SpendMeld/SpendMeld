import { unit } from "./finance";
import { useState } from "react";
import { ArrowRightLeft, Landmark, Plus, Trash2 } from "lucide-react";
import { api, Form, Modal, money, today, minor } from "./core";
import { calculate, type Statement, type Wallet } from "./finance";
export function Accounts({
  wallets,
  data,
  refresh,
}: {
  wallets: Wallet[];
  data: Statement;
  refresh: () => void;
}) {
  const [dialog, show] = useState(""),
    [err, fail] = useState("");
  const [requestId, setId] = useState("");
  function done() {
    show("");
    refresh();
  }
  return (
    <>
      <div className="line wrap">
        <div>
          <p>Total across accounts</p>
          <h2>{money(wallets.reduce((n, w) => n + w.balance, 0))}</h2>
        </div>
        <div className="actions">
          <button
            type="button"
            disabled={wallets.length < 2}
            onClick={() => {
              setId(crypto.randomUUID());
              show("Move money");
            }}
          >
            <ArrowRightLeft />
            Transfer
          </button>
          <button className="primary" type="button" onClick={() => show("New account")}>
            <Plus />
            New account
          </button>
        </div>
      </div>
      <p>
        Balances include opening amounts, assigned personal transactions and transfers across all dates.
        Group expenses and unassigned entries stay separate.
      </p>
      <div className="grid">
        {wallets.map((w) => (
          <section className="card" key={w.id}>
            <div className="line">
              <i>
                <Landmark />
              </i>
              <small>{w.kind}</small>
            </div>
            <h3>{w.name}</h3>
            <h2>{money(w.balance)}</h2>
            <small>Opening {money(w.opening)}</small>
          </section>
        ))}
      </div>
      <section className="card">
        <h3>Transfers this month</h3>
        {!data.transfers.length && (
          <div className="empty">
            Add two accounts to move funds between them. Transfers leave income and spending unchanged.
          </div>
        )}
        {data.transfers.map((t) => (
          <div className="row wrap" key={t.id}>
            <div>
              <b>
                {t.sender} → {t.receiver}
              </b>
              <small>{t.day}</small>
            </div>
            <b>{money(t.amount)}</b>
            <button
              type="button"
              aria-label="Reverse transfer"
              onClick={async () => {
                if (!confirm("Remove this transfer and reverse the movement?")) return;
                try {
                  await api(`/transfers/${t.id}`, {}, "DELETE");
                  done();
                } catch (e) {
                  fail((e as Error).message);
                }
              }}
            >
              <Trash2 />
            </button>
          </div>
        ))}
        {err && <p className="error">{err}</p>}
      </section>
      {dialog && (
        <Modal title={dialog} close={() => show("")}>
          {dialog === "New account" ? (
            <Form
              action="Save account"
              submit={async (d) => {
                const n = String(d.get("opening"));
                await api("/wallets", {
                  name: d.get("name"),
                  kind: d.get("kind"),
                  opening: (n.startsWith("-") ? -1 : 1) * minor(n.replace(/^-/, "") || "0"),
                });
                done();
              }}
            >
              <label>
                Account name
                <input name="name" maxLength={40} required placeholder="Everyday savings" />
              </label>
              <label>
                Account type
                <select name="kind">
                  {["Bank", "Cash", "Savings", "Card", "Other"].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
              <label>
                Opening balance ({unit()})
                <input name="opening" defaultValue="0" required />
              </label>
            </Form>
          ) : (
            <Form
              action="Record transfer"
              submit={async (d) => {
                const v = Object.fromEntries(d);
                if (v.src === v.dst) throw Error("Select different accounts");
                await api("/transfers", { ...v, amount: calculate(String(v.amount)), requestId });
                done();
              }}
            >
              {["src", "dst"].map((key, i) => (
                <label key={key}>
                  {i ? "To account" : "From account"}
                  <select name={key} defaultValue={wallets[i].id}>
                    {wallets.map((w) => (
                      <option value={w.id} key={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <label>
                Transfer amount ({unit()})
                <input name="amount" required inputMode="decimal" />
              </label>
              <label>
                Date
                <input name="day" type="date" defaultValue={today()} required />
              </label>
            </Form>
          )}
        </Modal>
      )}
    </>
  );
}
