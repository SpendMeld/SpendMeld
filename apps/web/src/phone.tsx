import { useEffect, useState } from "react";
import { Smartphone, CheckCircle2, ArrowUpRight } from "lucide-react";
import { api, Form, useRead, type User } from "./core";
import { mobile } from "./finance";

export type PhoneMode = "off" | "local" | "twilio";
type Ticket = { challenge: string; expiresIn: number; retryIn: number };
type Props = { mode: PhoneMode } & (
  | { link: true; done: (phone: string) => void }
  | { link?: false; done: (u: User) => void }
);
export function PhoneForm(props: Props) {
  const test = props.mode === "local";
  const [phone, setPhone] = useState(test ? "+12025550123" : "+91");
  const [name, setName] = useState("");
  const [step, setStep] = useState<Ticket>();
  const [now, setNow] = useState(Date.now());
  const [start, setStart] = useState(now);
  const [waiting, setWaiting] = useState(false);
  const [failure, fail] = useState("");
  const path = props.link ? "/account/phone" : "/phone";
  const seconds = Math.floor((now - start) / 1000);
  const wait = step ? Math.max(0, step.retryIn - seconds) : 0;
  const expires = step ? Math.max(0, step.expiresIn - seconds) : 0;
  useEffect(() => {
    if (!step) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step]);
  async function send() {
    const number = phone.replace(/[\s()-]/g, "");
    if (!/^\+[1-9]\d{7,14}$/.test(number)) throw Error("Include your country code, starting with +.");
    const next = await api<Ticket>(`${path}/start`, { phone: number });
    setPhone(number);
    setStep(next);
    setStart(Date.now());
    setNow(Date.now());
    fail("");
  }
  if (!step)
    return (
      <Form action="Send code" submit={send}>
        <label>
          Phone number
          <input
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={24}
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="+91 98765 43210"
          />
        </label>
        {!props.link && (
          <label>
            Display name for a new account (optional)
            <input
              name="displayName"
              maxLength={40}
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
        <small>
          {test
            ? "Local test only. Use +12025550100 to +12025550199. No SMS will be sent."
            : "By selecting Send code, you agree to receive a verification SMS via Twilio. Message and data rates may apply."}
        </small>
        {!props.link && (
          <small>
            First sign-in creates an account. Already use Google or email? Sign in that way and add your
            number under Account to keep your data.
          </small>
        )}
      </Form>
    );
  return (
    <div className="phone-step">
      <small>Code requested for •••• {phone.slice(-4)}. Never share it.</small>
      {test && (
        <div className="inbox-note">
          {mobile && !import.meta.env.DEV ? (
            "On the development computer, open http://localhost:8025."
          ) : (
            <a href="http://localhost:8025/" target="_blank" rel="noopener noreferrer">
              Open local SMS inbox <ArrowUpRight aria-hidden="true" />
            </a>
          )}
        </div>
      )}
      {expires > 0 ? (
        <Form
          key={step.challenge}
          action={props.link ? "Verify and link number" : "Verify and sign in"}
          submit={async (data) => {
            const body = {
              challenge: step.challenge,
              code: String(data.get("code")).trim(),
              name: name.trim() || undefined,
            };
            if (props.link) props.done((await api<{ phone: string }>(`${path}/verify`, body)).phone);
            else props.done(await api<User>(`${path}/verify`, body));
          }}
        >
          <label>
            6-digit code
            <input
              name="code"
              className="otp-digits"
              inputMode="numeric"
              pattern="[0-9]{6}"
              maxLength={6}
              autoComplete="one-time-code"
              placeholder="000000"
              required
            />
          </label>
          <small>
            Expires in {Math.floor(expires / 60)}:{String(expires % 60).padStart(2, "0")}
          </small>
        </Form>
      ) : (
        <p role="alert">This code expired. Request another code.</p>
      )}
      {failure && <p role="alert">{failure}</p>}
      <div className="line wrap">
        <button
          type="button"
          className="link"
          disabled={waiting || wait > 0}
          onClick={async () => {
            setWaiting(true);
            try {
              await send();
            } catch (e) {
              fail((e as Error).message);
            } finally {
              setWaiting(false);
            }
          }}
        >
          {wait ? `Resend in ${wait}s` : "Resend code"}
        </button>
        <button
          type="button"
          className="link"
          disabled={waiting}
          onClick={() => {
            setStep(undefined);
            fail("");
          }}
        >
          Change number
        </button>
      </div>
    </div>
  );
}
export function AccountPhone({ user }: { user: User }) {
  const { data } = useRead<{ phone: PhoneMode }>("/options", 0);
  const current = useRead<User>("/me", 0);
  const [override, setPhone] = useState<string | null>();
  const phone = override !== undefined ? override : current.data?.phone;
  const [link, setLink] = useState(false);
  const [message, setMessage] = useState("");
  if (current.error) return <p role="alert">{current.error}</p>;
  if (!current.data) return null;
  if (!phone && (!data?.phone || data.phone === "off")) return null;
  return (
    <div className="phone-section">
      <strong>
        <Smartphone /> Phone sign-in
      </strong>
      {message && (
        <small role="status">
          <CheckCircle2 />
          {message}
        </small>
      )}
      {phone && <small>Verified number ending in {phone}</small>}
      {!user.email ? (
        <small>This is your sign-in number. Keep access to your SIM.</small>
      ) : user.viaPhone ? (
        <small>Sign in with Google or your password to manage your phone number.</small>
      ) : phone ? (
        <Form
          action="Remove phone sign-in"
          submit={async () => {
            if (!confirm("Remove this number and sign out sessions opened with it?")) return;
            await api("/account/phone", {}, "DELETE");
            setPhone(null);
            setMessage("Phone sign-in removed.");
          }}
        >
          <small>You can still use your original sign-in method.</small>
        </Form>
      ) : link && data ? (
        <>
          <PhoneForm
            mode={data.phone}
            link
            done={(value) => {
              setPhone(value);
              setLink(false);
              setMessage("Phone linked to your account.");
            }}
          />
          <button type="button" className="link" onClick={() => setLink(false)}>
            Cancel
          </button>
        </>
      ) : (
        <button
          type="button"
          onClick={() => {
            setLink(true);
            setMessage("");
          }}
        >
          Add phone number
        </button>
      )}
    </div>
  );
}
