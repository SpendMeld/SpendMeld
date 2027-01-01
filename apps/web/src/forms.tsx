import { PhoneForm, type PhoneMode } from "./phone";
import { bankAlert } from "./bankAlert";
import { currency, factor } from "./finance";
import { Google, SwitchServer, WebStorage } from "./connection";
import { mobile, unit } from "./finance";
import { offline, calculate, type Wallet } from "./finance";
import { type Personal, useRead } from "./core";
import { PrivacyLink } from "./privacy";
import { useState } from "react";
import { ArrowUpRight, Check, Users, Smartphone, Eye, EyeOff, UserPlus, LogIn } from "lucide-react";
import { api, Brand, Form, CategoryField, money, today, minor, type User, type Detail } from "./core";
export function Login({ done }: { done: (u: User) => void }) {
  const { data: options, error } = useRead<{
    google: boolean;
    phone: PhoneMode;
    workspace: { mode: "local" | "remote"; alternate: string | null };
    passwords: boolean;
    registration: boolean;
  }>("/options", 0);
  const [phone, setPhoneLogin] = useState(false);
  const [register, set] = useState(false);
  const [visible, reveal] = useState(false);
  const [people, choose] = useState(3);
  return (
    <main className="login">
      <div className="gate">
        <Brand />
        <section>
          {location.pathname === "/delete-account" && (
            <p>
              To delete your SpendMeld account, sign in below. Open Account and choose Delete account.
              Confirm using your sign-in method. This removes personal transactions, budgets and
              credentials. Shared amounts remain under a former member label.
            </p>
          )}
          <header className="access-title">
            <span aria-hidden="true">
              {phone ? <Smartphone /> : register ? <UserPlus /> : <LogIn />}
            </span>
            <div>
              <h1>{phone ? "Phone sign-in" : register ? "Create your account" : "Welcome back"}</h1>
              <p>
                {phone
                  ? "Verify your number to join your workspace."
                  : register
                    ? "Track your spending and share bills with friends."
                    : "Sign in to your SpendMeld workspace."}
              </p>
            </div>
          </header>
          {!mobile && options?.workspace && <WebStorage workspace={options.workspace} />}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          {!options && !error && <p>Checking sign-in methods…</p>}
          {options?.phone && options.phone !== "off" && !register && (
            <div className="phone-login">
              {phone ? (
                <>
                  <PhoneForm mode={options.phone} done={done} />
                  <button type="button" className="link" onClick={() => setPhoneLogin(false)}>
                    Back to sign-in
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    reveal(false);
                    setPhoneLogin(true);
                  }}
                >
                  <Smartphone />
                  Continue with phone
                </button>
              )}
            </div>
          )}
          {!phone && options?.google && <Google done={done} />}
          {options &&
            !options.passwords &&
            !options.google &&
            (!options.phone || options.phone === "off") && (
              <p>Sign-in needs configuration. Set up Google OAuth or SMS verification on your server.</p>
            )}
          {!phone && options?.passwords && (
            <>
              <Form
                key={String(register)}
                action={register ? "Create account" : "Sign in"}
                submit={async (data) =>
                  done(await api<User>(register ? "/register" : "/login", Object.fromEntries(data)))
                }
              >
                {register && (
                  <label>
                    Name
                    <input name="name" required maxLength={40} autoComplete="name" />
                  </label>
                )}
                <label>
                  Email
                  <input
                    type="email"
                    name="email"
                    autoComplete="email"
                    required
                    placeholder="you@example.com"
                  />
                </label>
                <div className="access-password">
                  <label htmlFor="account-password">Password</label>
                  <div>
                    <input
                      id="account-password"
                      type={visible ? "text" : "password"}
                      autoComplete={register ? "new-password" : "current-password"}
                      name="password"
                      minLength={12}
                      maxLength={128}
                      required
                      placeholder={register ? "At least 12 characters" : "Enter your password"}
                    />
                    <button
                      type="button"
                      aria-label={visible ? "Hide characters" : "Show characters"}
                      aria-pressed={visible}
                      onClick={() => reveal(!visible)}
                    >
                      {visible ? <EyeOff /> : <Eye />}
                    </button>
                  </div>
                </div>
              </Form>
              {options.registration && (
                <div className="switch">
                  {register ? "Already have an account?" : "New to SpendMeld?"}{" "}
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      reveal(false);
                      set(!register);
                    }}
                  >
                    {register ? "Sign in" : "Create account"}
                    <ArrowUpRight />
                  </button>
                </div>
              )}
            </>
          )}
          <div className="actions wrap">
            <SwitchServer />
            <PrivacyLink />
          </div>
        </section>
      </div>
      <section className="example">
        <div>
          <small>TRY A SPLIT</small>
          <h1>
            One bill.
            <br />
            Everyone’s share.
          </h1>
          <div className="receipt">
            <div className="line">
              <strong>Dinner together</strong>
              <b>{money(1200 * factor())}</b>
            </div>
            <div className="line">
              <span>
                <Users /> People
              </span>
              <div className="counter">
                <button
                  type="button"
                  aria-label="Remove person"
                  disabled={people === 2}
                  onClick={() => choose(people - 1)}
                >
                  −
                </button>
                {people}
                <button
                  type="button"
                  aria-label="Add person"
                  disabled={people === 6}
                  onClick={() => choose(people + 1)}
                >
                  +
                </button>
              </div>
            </div>
            <div className="line">
              <span>Each person pays</span>
              <strong>{money((1200 * factor()) / people)}</strong>
            </div>
            <p>
              <Check /> You get back {money(1200 * factor() - (1200 * factor()) / people)} if you paid
              the bill.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
export function EntryForm({
  group,
  detail,
  done,
  month,
  initial,
  selectedDay,
  defaultMethod,
  me,
}: {
  group?: string;
  detail?: Detail;
  done: () => void;
  month: string;
  initial?: Pick<Personal, "title" | "amount" | "category"> & Partial<Personal>;
  selectedDay?: string;
  defaultMethod?: string;
  me?: string;
}) {
  const [requestId] = useState(() => crypto.randomUUID());
  const { data: wallets } = useRead<Wallet[]>(group ? "" : "/wallets", 0);
  const [alertHint, setAlertHint] = useState("");
  const [formula, setFormula] = useState(initial ? String(initial.amount / factor()) : "");
  let preview = "";
  try {
    if (/[+*/-]/.test(formula)) preview = money(calculate(formula));
  } catch {}
  const [method, change] = useState(defaultMethod ?? "equal"),
    [multiple, toggle] = useState(false);
  const [selected, select] = useState(
    () => detail?.members.filter((m) => !m.removed).map((m) => m.uid) ?? [],
  );
  return (
    <Form
      action={group ? "Save split" : "Save transaction"}
      submit={async (data) => {
        const { amount, ...base } = Object.fromEntries(data);
        if (!base.wallet) delete base.wallet;
        const parts = selected.map((uid) => ({
          uid,
          value:
            method === "equal"
              ? 1
              : method === "shares"
                ? Number(data.get(uid))
                : minor(String(data.get(uid)), method === "percent" ? 100 : factor()),
        }));
        for (const p of parts) delete base[p.uid];
        const total = calculate(String(amount));
        const contributions = multiple
          ? detail?.members
              .filter((m) => !m.removed)
              .map((m) => {
                const field = `paid-${m.uid}`;
                delete base[field];
                return { uid: m.uid, amount: minor(String(data.get(field) || "0")) };
              })
              .filter((c) => c.amount > 0)
          : undefined;
        if (contributions) {
          if (contributions.length < 2 || contributions.reduce((n, p) => n + p.amount, 0) !== total)
            throw Error("Enter at least two payments that add up to the full bill.");
          if (!offline && !contributions.some((p) => p.uid === me))
            throw Error("Include your own payment when recording this bill.");
        }
        if (method === "adjustment" && parts.reduce((a, p) => a + p.value, 0) > total)
          throw Error("Extras exceed the bill.");
        await api("/entries", {
          ...base,
          monthly: data.has("monthly"),
          amount: total,
          contributions,
          requestId,
          ...(group ? { group, kind: "expense", split: { method, parts } } : {}),
        });
        done();
      }}
    >
      {!group && !initial && currency === "INR" && (
        <details>
          <summary>Fill from bank SMS</summary>
          <label>
            Paste a completed INR transaction. Never paste OTPs or passwords.
            <textarea
              maxLength={800}
              autoComplete="off"
              spellCheck={false}
              onPaste={(event) => {
                event.preventDefault();
                const data = bankAlert(event.clipboardData.getData("text/plain"));
                const form = event.currentTarget.form;
                if (!data || !form) {
                  setAlertHint("No clear INR transaction found. Enter the details manually.");
                  return;
                }
                for (const key of ["title", "category", "kind"] as const) {
                  const field = form.elements.namedItem(key);
                  if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement)
                    field.value = data[key];
                }
                setFormula(data.amount);
                setAlertHint("Check the details, date and account before saving.");
              }}
            />
          </label>
          <small role="status">{alertHint}</small>
        </details>
      )}
      {!group && (
        <label>
          Type
          <select name="kind" defaultValue={initial?.kind}>
            <option value="expense">Expense</option>
            <option value="income">Income</option>
          </select>
        </label>
      )}
      <label>
        Description
        <input
          defaultValue={initial?.title}
          name="title"
          required
          maxLength={90}
          placeholder="e.g. Groceries"
        />
      </label>
      <label>
        Amount ({unit()})
        <input
          name="amount"
          value={formula}
          onChange={(e) => setFormula(e.target.value)}
          required
          inputMode="decimal"
          maxLength={120}
          placeholder="0.00 or 180 + 60 / 2"
        />
      </label>
      <div className="calc">
        <small>{preview || "Amount calculator"}</small>
        {["+", "-", "*", "/"].map((op) => (
          <button type="button" key={op} onClick={() => setFormula(formula + op)}>
            {op === "*" ? "×" : op === "/" ? "÷" : op}
          </button>
        ))}
      </div>
      <div className="pair">
        <CategoryField value={initial?.category} />
        <label>
          Date
          <input
            name="day"
            type="date"
            required
            min="1900-01-01"
            max="2200-12-31"
            defaultValue={
              selectedDay ?? (group || month === today().slice(0, 7) ? today() : `${month}-01`)
            }
          />
        </label>
      </div>
      {!group && (
        <>
          <div className="pair">
            <label>
              Account
              <select name="wallet" key={wallets?.length} defaultValue={initial?.wallet ?? ""}>
                <option value="">Unassigned</option>
                {wallets?.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Subcategory
              <input
                name="subcategory"
                maxLength={40}
                defaultValue={initial?.subcategory}
                placeholder="Groceries"
              />
            </label>
          </div>
          <details className="more-fields">
            <summary>Tags and notes</summary>
            <label>
              Tags
              <input
                name="tags"
                defaultValue={initial?.tags}
                maxLength={100}
                placeholder="Home, weekend"
              />
            </label>
            <label>
              Note
              <input name="note" defaultValue={initial?.note} maxLength={240} />
            </label>
          </details>
        </>
      )}
      {!group && (
        <label className="choice">
          <input type="checkbox" name="monthly" />
          Repeat monthly from this date
        </label>
      )}
      {detail && (
        <>
          {detail.members.filter((m) => !m.removed).length > 1 && (
            <label className="choice">
              <input type="checkbox" checked={multiple} onChange={(e) => toggle(e.target.checked)} />
              Multiple people paid
            </label>
          )}
          {multiple && (
            <>
              <small>
                Enter what each person paid, including your own contribution. Leave non-payers blank.
              </small>
              {detail.members
                .filter((m) => !m.removed)
                .map((m) => (
                  <label key={m.uid}>
                    {m.name} paid ({unit()})
                    <input name={`paid-${m.uid}`} inputMode="decimal" placeholder="0.00" />
                  </label>
                ))}
            </>
          )}
          {offline && !multiple && (
            <label>
              Paid by
              <select name="payer">
                {detail.members.map((m) => (
                  <option value={m.uid} key={m.uid}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            {offline || multiple ? "Split by" : "You paid · Split by"}
            <select value={method} onChange={(e) => change(e.target.value)}>
              <option value="equal">Equal amounts</option>
              <option value="exact">Exact amounts ({unit()})</option>
              <option value="percent">Percentages (%)</option>
              <option value="shares">Number of shares</option>
              <option value="adjustment">Equal plus extras ({unit()})</option>
            </select>
          </label>
          {method === "adjustment" && (
            <small>Assign extras first. The remaining amount is split equally.</small>
          )}
          {detail.members
            .filter((m) => !m.removed)
            .map((m) => (
              <div className="line" key={m.uid}>
                <label className="choice">
                  <input
                    type="checkbox"
                    checked={selected.includes(m.uid)}
                    onChange={(e) =>
                      select(
                        e.target.checked ? [...selected, m.uid] : selected.filter((i) => i !== m.uid),
                      )
                    }
                  />
                  {m.name} · {m.uid.slice(0, 6)}
                </label>
                {method !== "equal" && selected.includes(m.uid) && (
                  <input
                    key={method}
                    aria-label={`${m.name} share`}
                    name={m.uid}
                    className="portion"
                    type="number"
                    step={method === "shares" || (method !== "percent" && factor() === 1) ? 1 : 0.01}
                    min={0}
                    required
                    defaultValue={method === "shares" ? 1 : method === "adjustment" ? 0 : undefined}
                  />
                )}
              </div>
            ))}
        </>
      )}
    </Form>
  );
}
