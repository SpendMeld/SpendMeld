import { useCallback, useEffect, useState, useRef } from "react";
import { QrCode, Download, LockKeyhole, Trash2, ShieldCheck, CreditCard } from "lucide-react";
import { z } from "zod";
import { Form, minor, type User } from "./core";
import { Mark } from "./logo";
import { server } from "./finance";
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
  async function generate(d: FormData) {
    fail("");
    set(undefined);
    const info = request(d),
      version = revision.current;
    const QR = await import("qrcode");
    await QR.toCanvas(canvas.current, info.uri, {
      width: 768,
      margin: 4,
      errorCorrectionLevel: "M",
      color: { dark: "#101629", light: "#ffffff" },
    });
    if (revision.current === version) set(info);
  }
  async function save() {
    if (!canvas.current) return;
    const blob = await new Promise<Blob | null>((done) => canvas.current?.toBlob(done, "image/png"));
    if (!blob) throw Error("Unable to export the QR image");
    await saveFile(new Uint8Array(await blob.arrayBuffer()), "SpendMeld-UPI.png", "image/png");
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
      <section className="card qr-panel">
        <div className="brand">
          <Mark />
          SpendMeld
        </div>
        {!result && (
          <>
            <QrCode size={72} />
            <h2>Payment QR</h2>
            <p>
              Check the UPI ID before sharing. The payer should verify your bank-displayed name before
              approving a transfer.
            </p>
          </>
        )}
        <canvas aria-label="UPI payment QR" hidden={!result} ref={canvas} />
        {result && (
          <>
            <h2>{result.name}</h2>
            <b>{result.address}</b>
            {result.linked && <small>Number ending {result.linked.slice(-4)} · supplied by you</small>}
            {result.amount && <h2>₹{result.amount}</h2>}
            <button type="button" onClick={() => save().catch((e) => fail(e.message))}>
              <Download />
              Save QR image
            </button>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <small>
          Verify receipt in your bank app. SpendMeld cannot confirm transfers. Never enter a PIN to
          receive money.
        </small>
      </section>
    </div>
  );
}

const networks = ["Visa", "Mastercard", "RuPay", "American Express", "Discover", "Other"] as const;
const card = z.strictObject({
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
export const cardSlot = (id: string) => `cards:${server}:${id}`;
export async function eraseCards(id: string) {
  const slot = cardSlot(id),
    box = await current(slot);
  if (box) await commit(box.iv, undefined, slot);
}
export function Locker({ user }: { user: User }) {
  const slot = cardSlot(user.id);
  const [open, set] = useState<Vault>(),
    [exists, found] = useState<boolean>(),
    [error, fail] = useState("");
  const counter = useRef(0);
  const close = useCallback(() => {
    counter.current++;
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
        <h2>Private card references</h2>
        <p>
          Save the issuer, network and last four digits only. Never enter a full number, PIN or security
          code.
        </p>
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
            action="Save card reference"
            submit={async (d) => {
              const result = card.safeParse(Object.fromEntries(d));
              if (!result.success)
                throw Error("Use letters for the issuer and exactly four digits for the ending.");
              if (open.state.length >= 60) throw Error("Remove a card to make space.");
              await write([...open.state, result.data]);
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
          <div key={c.issuer + c.network + c.digits + String(i)} className="plastic">
            <div className="line">
              <b>{c.issuer}</b>
              <span>{c.network}</span>
            </div>
            <CreditCard />
            <h2>•••• •••• •••• {c.digits}</h2>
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
