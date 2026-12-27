import { planSchema, StatementTracker } from "./statementTracker";
import { BankCard } from "./bank";
import { useCallback, useEffect, useState, useRef } from "react";
import { Download, LockKeyhole, Trash2, ShieldCheck, CreditCard } from "lucide-react";
import { z } from "zod";
import { Form, minor, type User } from "./core";
import { paintPayment } from "./paymentQr";
import { saveFile } from "./native";
import { create, unlock, seal, commit, current } from "./vault";

type Request = { name: string; address: string; amount: string; uri: string; linked: string };
function request(form: FormData): Request {
  const read = (key: string) => String(form.get(key) ?? "").trim();
  const name = read("payee"),
    identifier = read("identifier"),
    note = read("note"),
    input = read("amount");
  const number = /^[0-9]{8,10}$/.test(identifier);
  const address = number ? read("linked") : identifier;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,127}@[a-zA-Z][a-zA-Z0-9.-]{1,63}$/.test(address))
    throw Error("Enter your exact UPI ID from your payment app, including the @handle.");
  if (!name || /[\p{Cc}\p{Cf}]/u.test(name + note)) throw Error("Check the payee name and note.");
  const amount = input ? (minor(input, 100) / 100).toFixed(2) : "";
  if (amount === "0.00") throw Error("Use a positive amount or leave it empty.");
  const values = { pa: address, pn: name, cu: "INR", am: amount, tn: note };
  const uri = `upi://pay?${Object.entries(values)
    .filter(([, v]) => v)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join("&")}`;
  return { name, address, amount, uri, linked: number ? identifier : "" };
}
export function Payments({ user }: { user: User }) {
  const [result, set] = useState<Request>(),
    [id, change] = useState(""),
    [error, fail] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const linked = /^\d{8,10}$/.test(id.trim());
  const revision = useRef(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const png = useRef<File | null>(null);
  const [status, notify] = useState("");
  async function generate(d: FormData) {
    fail("");
    notify("");
    const info = request(d),
      version = ++revision.current;
    if (!canvas.current) return;
    const blob = await paintPayment(canvas.current, info.uri);
    if (version !== revision.current) return;
    png.current = new File([blob], "SpendMeld-UPI.png", { type: "image/png" });
    set(info);
    dialog.current?.showModal();
  }
  function close() {
    const el = dialog.current;
    if (!el) return;
    const finish = () => {
      el.close();
      set(undefined);
      png.current = null;
    };
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return finish();
    el.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(8px)" }], 140).onfinish = finish;
  }
  async function act(action: "save" | "share" | "copy") {
    const file = png.current;
    if (!file || !result) return;
    fail("");
    notify("");
    try {
      if (action === "copy") {
        await navigator.clipboard.writeText(result.address);
        notify("UPI ID copied");
      } else if (action === "share" && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        await saveFile(new Uint8Array(await file.arrayBuffer()), file.name, file.type);
        if (action === "share") notify("File sharing unavailable. Share the downloaded PNG.");
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      fail(
        action === "copy"
          ? "Select the UPI ID and copy it manually."
          : "Could not export. Try Download QR again.",
      );
    }
  }
  return (
    <div className="report-grid">
      <section
        className="card"
        onInput={() => {
          revision.current++;
          set(undefined);
        }}
      >
        <h2>Receive via UPI</h2>
        <p>Generate a payment QR here on your device. UPI requests use Indian rupees.</p>
        <Form submit={generate} action="Generate QR">
          <label>
            UPI ID or UPI number
            <input
              required
              name="identifier"
              value={id}
              onChange={(e) => change(e.target.value)}
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              placeholder="yourname@bank"
              maxLength={192}
            />
          </label>
          {linked && (
            <label>
              Linked UPI ID
              <input
                required
                name="linked"
                placeholder="yourname@bank"
                autoCapitalize="none"
                spellCheck={false}
              />
              <small>
                Confirm the linked ID in your bank app. A number alone cannot be resolved offline.
              </small>
            </label>
          )}
          <label>
            Payee name
            <input name="payee" required defaultValue={user.name} maxLength={50} />
          </label>
          <label>
            Request amount (₹)
            <input name="amount" inputMode="decimal" placeholder="Optional" />
          </label>
          <label>
            Payment note
            <input name="note" maxLength={60} placeholder="Optional" />
          </label>
        </Form>
      </section>
      <BankCard name={user.name} />
      <dialog
        className="payment-popup"
        ref={dialog}
        aria-labelledby="payment-title"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <h2 id="payment-title">Scan to pay</h2>
        <canvas aria-label="UPI payment QR" ref={canvas} />
        {result && (
          <>
            <strong>{result.name}</strong>
            <div>{result.address}</div>
            {result.linked && <small>Number ending {result.linked.slice(-4)} · supplied by you</small>}
            {result.amount && <h2>₹{result.amount}</h2>}
          </>
        )}
        <p>Verify receipt in your bank app. Never enter a PIN to receive money.</p>
        <div className="payment-actions">
          <button type="button" onClick={() => act("save")}>
            <Download size={16} />
            Download QR
          </button>
          <button type="button" onClick={() => act("share")}>
            Share QR
          </button>
          <button type="button" onClick={() => act("copy")}>
            Copy UPI ID
          </button>
          <button type="button" onClick={close}>
            Close
          </button>
        </div>
        <div role="status">{status}</div>
        {error && <p role="alert">{error}</p>}
      </dialog>
    </div>
  );
}

const networks = ["Visa", "Mastercard", "RuPay", "American Express", "Discover", "Other"] as const;
function validPan(number: string) {
  let sum = 0;
  for (const [i, digit] of [...number].reverse().entries()) {
    const n = Number(digit) * (i % 2 ? 2 : 1);
    sum += n > 9 ? n - 9 : n;
  }
  return sum % 10 === 0 && !/^(.)\1+$/.test(number);
}
const details = z.strictObject({
  holder: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[^\p{Cc}\p{Cf}]+$/u),
  number: z
    .string()
    .regex(/^\d{12,19}$/)
    .refine(validPan),
  expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/),
  cvv: z.string().regex(/^\d{3,4}$/),
});
const card = z.strictObject({
  details: details.optional(),
  plan: planSchema.optional(),
  issuer: z
    .string()
    .trim()
    .min(1)
    .max(36)
    .regex(/^[\p{L}\p{M} .&'-]+$/u),
  network: z.enum(networks),
  digits: z.string().regex(/^\d{4}$/),
});
const cards = z.array(card).max(60);
type Cards = z.infer<typeof cards>;
type Vault = Awaited<ReturnType<typeof create<Cards>>>;
export const cardSlot = (id: string) => `cards::${id}`;
export async function eraseCards(id: string) {
  const slot = cardSlot(id),
    box = await current(slot);
  if (box) await commit(box.iv, undefined, slot);
}
function RevealCard({ index, box }: { index: number; box: Vault["box"] }) {
  const [prompt, ask] = useState(false);
  const [value, show] = useState<z.infer<typeof details>>();
  const version = useRef(0);
  const hide = useCallback(() => {
    version.current++;
    ask(false);
    show(undefined);
  }, []);
  useEffect(() => {
    const timer = value ? setTimeout(hide, 15000) : undefined;
    return () => {
      clearTimeout(timer);
      version.current++;
    };
  }, [value, hide]);
  if (value)
    return (
      <div style={{ overflowWrap: "anywhere", userSelect: "none" }}>
        <p>{value.holder}</p>
        <strong>{value.number.replace(/(.{4})(?=.)/g, "$1 ")}</strong>
        <p>
          Expires {value.expiry} · CVV {value.cvv}
        </p>
        <button type="button" onClick={hide}>
          Hide details
        </button>
      </div>
    );
  if (!prompt)
    return (
      <button type="button" onClick={() => ask(true)}>
        Show details
      </button>
    );
  return (
    <>
      <Form
        action="Reveal for 15 seconds"
        submit={async (d) => {
          const token = version.current;
          const verified = await unlock(String(d.get("verify")), box, (x) => cards.parse(x));
          if (token === version.current && !document.hidden) show(verified.state[index]?.details);
        }}
      >
        <label>
          Confirm locker passphrase
          <input name="verify" type="password" autoComplete="off" required maxLength={128} />
        </label>
      </Form>
      <button type="button" onClick={hide}>
        Cancel
      </button>
    </>
  );
}

export function Locker({ user }: { user: User }) {
  const slot = cardSlot(user.id);
  const [full, chooseFull] = useState(false);
  const [open, set] = useState<Vault>(),
    [exists, found] = useState<boolean>(),
    [error, fail] = useState("");
  const counter = useRef(0);
  const close = useCallback(() => {
    counter.current++;
    chooseFull(false);
    set(undefined);
  }, []);
  useEffect(() => {
    current(slot)
      .then((v) => found(!!v))
      .catch(() => fail("Device storage unavailable."));
    const hide = () => {
      if (document.hidden) close();
    };
    window.addEventListener("pagehide", close);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", close);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [slot, close]);
  useEffect(() => {
    if (open) {
      const timer = setTimeout(close, 60000);
      return () => clearTimeout(timer);
    }
  }, [open, close]);
  async function enter(d: FormData) {
    const pass = String(d.get("pass")),
      version = counter.current;
    if (!exists && d.get("confirm") !== pass) throw Error("The passphrases must match.");
    const value = exists
      ? await unlock(pass, await current(slot), (x) => cards.parse(x))
      : await create<Cards>(pass, []);
    if (!exists) await commit(undefined, value.box, slot);
    found(true);
    if (version === counter.current && !document.hidden) set(value);
  }
  async function write(data: Cards) {
    if (!open) return;
    const version = counter.current;
    const next = await seal(cards.parse(data), open.key, open.box.salt);
    await commit(open.box.iv, next.box, slot);
    if (counter.current === version) set(next);
  }
  return (
    <div className="report-grid">
      <section className="card">
        <div className="vault-mark">
          <ShieldCheck />
        </div>
        <h2>Private card locker</h2>
        <p>Track statements, limits and EMIs using just the last four digits. Never enter a PIN.</p>
        {!open && exists !== undefined && (
          <Form action={exists ? "Unlock cards" : "Create card lock"} submit={enter}>
            <label>
              Card passphrase
              <input
                type="password"
                name="pass"
                minLength={12}
                maxLength={128}
                autoComplete="off"
                required
              />
            </label>
            {!exists && (
              <label>
                Repeat passphrase
                <input
                  type="password"
                  name="confirm"
                  minLength={12}
                  maxLength={128}
                  autoComplete="off"
                  required
                />
              </label>
            )}
            <small>Use a separate passphrase of 12 or more characters. It cannot be recovered.</small>
          </Form>
        )}
        {open && (
          <Form
            key={open.box.iv}
            action={full ? "Save full card" : "Save card reference"}
            submit={async (d) => {
              const { issuer, network, digits, ...fields } = Object.fromEntries(d);
              const number = String(fields.number ?? "").replace(/[ -]/g, "");
              const result = card.safeParse(
                full
                  ? { issuer, network, digits: number.slice(-4), details: { ...fields, number } }
                  : { issuer, network, digits },
              );
              if (!result.success)
                throw Error(
                  full
                    ? "Check the issuer, name, card number, MM/YY expiry and 3 or 4 digit CVV."
                    : "Use letters for the issuer and exactly four digits for the ending.",
                );
              if (open.state.length >= 60) throw Error("Remove a card to make space.");
              await write([...open.state, result.data]);
              chooseFull(false);
            }}
          >
            <label>
              Issuer
              <input required name="issuer" maxLength={36} autoComplete="off" placeholder="Bank name" />
            </label>
            <label>
              Network
              <select name="network">
                {networks.map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <label>
              Storage
              <select
                aria-label="Storage"
                value={full ? "full" : "ending"}
                onChange={(e) => chooseFull(e.target.value === "full")}
              >
                <option value="ending">Last four only</option>
                <option value="full">Full card</option>
              </select>
            </label>
            {full ? (
              <fieldset>
                <legend>Personal device only</legend>
                <p>Saving a CVV with the number increases risk. Use only on a trusted private device.</p>
                <label>
                  Cardholder name
                  <input required name="holder" maxLength={80} autoComplete="off" spellCheck={false} />
                </label>
                <label>
                  Card number
                  <input
                    required
                    name="number"
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={23}
                  />
                </label>
                <label>
                  Expiry (MM/YY)
                  <input required name="expiry" placeholder="MM/YY" autoComplete="off" maxLength={5} />
                </label>
                <label>
                  CVV
                  <input
                    required
                    name="cvv"
                    type="password"
                    autoComplete="off"
                    inputMode="numeric"
                    maxLength={4}
                    minLength={3}
                  />
                </label>
              </fieldset>
            ) : (
              <label>
                Last four digits
                <input
                  required
                  name="digits"
                  inputMode="numeric"
                  autoComplete="off"
                  minLength={4}
                  maxLength={4}
                  pattern="[0-9]{4}"
                />
              </label>
            )}
          </Form>
        )}
        {error && <p role="alert">{error}</p>}
      </section>
      <section className="card">
        <div className="line">
          <h3>{open ? "Your cards" : "Locked"}</h3>
          {open && (
            <button type="button" onClick={close}>
              <LockKeyhole />
              Lock cards
            </button>
          )}
        </div>
        {open?.state.map((c, i) => (
          <div className="managed-card" key={open.box.iv + String(i)}>
            <div className="plastic">
              <div className="line">
                <b>{c.issuer}</b>
                <span>{c.network}</span>
              </div>
              <CreditCard />
              <h2>•••• •••• •••• {c.digits}</h2>
              {c.details && <RevealCard index={i} box={open.box} />}
              <button
                type="button"
                onClick={() => {
                  if (confirm("Remove this reference?"))
                    write(open.state.filter((_, j) => i !== j)).catch((e) => fail(e.message));
                }}
              >
                <Trash2 />
                Remove
              </button>
            </div>
            <StatementTracker
              issuer={c.issuer}
              plan={c.plan}
              save={(plan) => write(open.state.map((v, j) => (j === i ? { ...v, plan } : v)))}
            />
          </div>
        ))}
        {!open && (
          <div className="plastic">
            <LockKeyhole />
            <h2>•••• •••• •••• ••••</h2>
          </div>
        )}
        <p>
          Encrypted on this device. Cards lock on exit, when hidden, or after a minute. They are excluded
          from ledger backups and reports.
        </p>
        {open && (
          <button
            className="negative"
            type="button"
            onClick={async () => {
              if (confirm("Delete the card lock and its references?")) {
                try {
                  await commit(open.box.iv, undefined, slot);
                  close();
                  found(false);
                } catch {
                  fail("Please reopen your locker and retry.");
                }
              }
            }}
          >
            Erase card lock
          </button>
        )}
      </section>
    </div>
  );
}

export async function changeCardPassword(id: string, old: string, next: string) {
  const slot = cardSlot(id),
    box = await current(slot);
  if (!box) throw Error("Create your card locker in CC Manager first.");
  const unlocked = await unlock(old, box, (x) => cards.parse(x));
  const replacement = await create(next, unlocked.state);
  await commit(box.iv, replacement.box, slot);
}
