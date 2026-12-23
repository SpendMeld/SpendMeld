// Provider HTTP is simulated. Requests to SpendMeld, sessions and the restricted
// database role are real. No SMS leaves this test.
import assert from "node:assert/strict";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { once } from "node:events";
import test from "node:test";

const key = `SK${randomBytes(16).toString("hex")}`;
const secret = randomUUID();
const service = `VA${randomBytes(16).toString("hex")}`;
Object.assign(process.env, {
  SMS_PROVIDER: "twilio",
  SMS_PREFIXES: "+91",
  TWILIO_VERIFY_SERVICE_SID: service,
  TWILIO_API_KEY_SID: key,
  TWILIO_API_KEY_SECRET: secret,
  PASSWORD_LOGIN: "yes",
  PASSWORD_REGISTRATION: "yes",
});
const { app } = await import("../src/app.ts");
const { origin, digest } = await import("../src/auth.ts");
const { db } = await import("../src/db.ts");
const { validateSms } = await import("../src/sms.ts");
const { readWorkspace } = await import("../src/workspace.ts");

test("local inbox and workspace configuration fail closed", () => {
  const cfg = { NODE_ENV: "development", APP_ORIGIN: "http://localhost:5173", SMS_PROVIDER: "local" };
  assert.equal(validateSms({}).provider, "off");
  assert.equal(validateSms(cfg).provider, "local");
  for (const change of [
    { APP_ORIGIN: "https://public.example" },
    { NODE_ENV: "production" },
    { OUTLAY_TLS: "yes" },
    { PGHOST: "prod.internal" },
    { HOST: "0.0.0.0" },
    { WORKSPACE_MODE: "remote" },
    { SMS_PROVIDER: "twilio" },
    { SMS_PROVIDER: "unknown" },
  ])
    assert.throws(() => validateSms({ ...cfg, ...change }));
  for (const alternate of [
    "http://another.example",
    "https://admin:secret@example.org",
    "https://localhost:1234",
    "https://example.org/login",
    "javascript:alert(1)",
  ])
    assert.throws(() => readWorkspace({ ...cfg, ALTERNATE_WORKSPACE_URL: alternate }));
  assert.deepEqual(readWorkspace({ ...cfg, ALTERNATE_WORKSPACE_URL: "https://outlay.example.org" }), {
    mode: "local",
    alternate: "https://outlay.example.org",
  });
});
test("OTP limits, approved identity, one-time sessions, group privacy, linking and deletion", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.end();
  });
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const realFetch = globalThis.fetch;
  const tickets = new Map();
  let fault = "",
    calls = 0;
  const smsCode = String(randomInt(1000000)).padStart(6, "0");
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    calls++;
    const endpoint = `https://verify.twilio.com/v2/Services/${service}/`;
    assert.equal(opts.method, "POST");
    assert.equal(opts.redirect, "error");
    assert.equal(
      opts.headers.Authorization,
      `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}`,
    );
    assert.equal(opts.headers["Content-Type"], "application/x-www-form-urlencoded");
    assert.ok(opts.signal);
    if (fault === "unavailable") return new Response("private failure", { status: 500 });
    if (fault === "limit") return new Response("", { status: 429 });
    let to,
      sid,
      status = "pending";
    if (url === `${endpoint}Verifications`) {
      sid = `VE${randomBytes(16).toString("hex")}`;
      to = opts.body.get("To");
      assert.equal(opts.body.get("Channel"), "sms");
      tickets.set(sid, to);
    } else {
      assert.equal(url, `${endpoint}VerificationCheck`);
      sid = opts.body.get("VerificationSid");
      to = tickets.get(sid);
      assert.ok(to);
      if (opts.body.get("Code") === smsCode) status = "approved";
    }
    if (fault === "destination") to = "+911234567890";
    if (fault === "sid") sid = `VE${randomBytes(16).toString("hex")}`;
    return Response.json({
      to,
      sid,
      status,
      channel: "sms",
      service_sid: fault === "service" ? "wrong" : service,
    });
  });
  async function call(path, body, expected = 200, options = {}) {
    const response = await realFetch(base + path, {
      method: options.method ?? (body ? "POST" : "GET"),
      headers: {
        "Content-Type": "application/json",
        "X-Outlay": options.native ? "native" : "1",
        ...(!options.native ? { Origin: options.origin ?? origin } : {}),
        ...(options.cookie ? { cookie: options.cookie } : {}),
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      },
      body: JSON.stringify(body),
    });
    const value = await response.json();
    if (expected) assert.equal(response.status, expected, `${path} ${value.error ?? response.status}`);
    return { status: response.status, value, cookie: response.headers.get("set-cookie")?.split(";")[0] };
  }
  const number = () => `+919${randomInt(100000000, 1000000000)}`;
  const ticket = async (phone, options = {}, prefix = "/phone") => {
    const r = await call(`${prefix}/start`, { phone }, 200, options);
    assert.deepEqual(Object.keys(r.value).sort(), ["challenge", "expiresIn", "retryIn"]);
    assert.equal(r.value.expiresIn, 300);
    assert.equal(r.value.retryIn, 45);
    return { challenge: r.value.challenge, code: smsCode };
  };
  const phone = number();
  await call("/phone/start", { phone }, 403, { origin: "https://other.example" });
  await call("/phone/start", { phone: "+12025550123" }, 400);
  await call("/phone/start", { phone: "0123456789" }, 400);
  assert.equal(calls, 0);
  const web = await ticket(phone);
  await call("/phone/start", { phone }, 429);
  assert.equal(calls, 1);
  await call("/phone/verify", web, 400, { native: true });
  assert.equal(calls, 1);
  const wrong = smsCode === "000000" ? "000001" : "000000";
  await call("/phone/verify", { ...web, code: wrong }, 400);
  assert.equal((await db.query("select 1 from phone_identities where phone=$1", [phone])).rowCount, 0);
  const [a, b] = await Promise.all(
    [1, 2].map(() => call("/phone/verify", { ...web, name: "Nisha" }, 0)),
  );
  assert.deepEqual([a.status, b.status].sort(), [200, 400]);
  const member = a.status === 200 ? a : b;
  assert.ok(member.cookie);
  assert.equal(member.value.phone, phone.slice(-4));
  assert.equal(member.value.email, null);
  assert.ok(!JSON.stringify(member.value).includes(phone));
  assert.ok(!member.value.token);
  await call("/phone/verify", web, 400);
  const identity = await call("/me", undefined, 200, member);
  assert.equal(identity.value.name, "Nisha");
  await call("/account/phone", {}, 403, { ...member, method: "DELETE" });
  const expired = await ticket(number());
  await db.query("UPDATE phone_challenges SET expires=now()-interval '1 second' WHERE digest=$1", [
    digest(expired.challenge),
  ]);
  await call("/phone/verify", expired, 400);
  const blocked = await ticket(number());
  for (let n = 0; n < 5; n++) await call("/phone/verify", { ...blocked, code: wrong }, 400);
  const before = calls;
  await call("/phone/verify", blocked, 400);
  assert.equal(calls, before);
  for (const type of ["destination", "sid", "service"]) {
    const altered = await ticket(number());
    fault = type;
    await call("/phone/verify", altered, type === "service" ? 503 : 400);
    fault = "";
  }
  fault = "unavailable";
  const failure = await call("/phone/start", { phone: number() }, 503);
  assert.ok(!failure.value.error.includes("private"));
  fault = "limit";
  await call("/phone/start", { phone: number() }, 429);
  fault = "";
  const owner = await call("/register", {
    email: `${randomUUID()}@example.org`,
    password: randomUUID(),
    name: "Anil",
  });
  const group = await call("/groups", { name: "Rent" }, 201, owner);
  const ask = `/groups/${group.value.id}/ask`;
  const unknown = await call(ask, { phone: number() }, 200, owner);
  const invited = await call(ask, { phone }, 200, owner);
  assert.deepEqual(unknown.value, invited.value);
  const inbox = await call("/groups/inbox", undefined, 200, member);
  assert.equal(inbox.value[0].name, "Rent");
  const linkNumber = number();
  const link = await ticket(linkNumber, owner, "/account/phone");
  await call("/phone/verify", link, 400);
  await call("/account/phone/verify", link, 400, member);
  await call("/account/phone/verify", link, 200, owner);
  const removePause = async (p) =>
    db.query("DELETE FROM limits WHERE key=$1", [digest(`twilio:sms-pause:${p}`)]);
  await removePause(linkNumber);
  const native = { native: true };
  const signed = await call("/phone/verify", await ticket(linkNumber, native), 200, native);
  assert.equal(signed.value.id, owner.value.id);
  assert.equal(signed.cookie, undefined);
  const mobile = { native: true, token: signed.value.token };
  assert.equal((await call("/me", undefined, 200, mobile)).value.name, "Anil");
  await call("/account/phone", {}, 200, { ...owner, method: "DELETE" });
  await call("/me", undefined, 401, mobile);
  await removePause(phone);
  const first = await ticket(phone);
  await removePause(phone);
  const replacement = await ticket(phone);
  await call("/phone/verify", first, 400);
  const again = await call("/phone/verify", { ...replacement, name: "Different" });
  assert.equal(again.value.id, member.value.id);
  assert.equal(again.value.name, "Nisha");
  await call("/account", { password: "DELETE" }, 200, { ...again, method: "DELETE" });
  assert.equal((await db.query("SELECT 1 FROM phone_identities WHERE phone=$1", [phone])).rowCount, 0);
  await call("/me", undefined, 401, member);
});
