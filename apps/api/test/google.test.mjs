// Use a simulated provider. All application routes and database writes are real.
import { randomUUID, randomBytes } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";
import test from "node:test";
import { OAuth2Client } from "google-auth-library";
process.env.GOOGLE_CLIENT_ID = "test.apps.googleusercontent.com";
process.env.GOOGLE_CLIENT_SECRET = randomUUID();
process.env.PASSWORD_LOGIN = "no";
process.env.SMS_PROVIDER = "off";
const { app } = await import("../src/app.ts");
const { digest } = await import("../src/auth.ts");
const { db } = await import("../src/db.ts");

test("Google sign-in binds nonce, state, browser and a single-use device exchange", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.end();
  });
  await once(server, "listening");
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const uid = randomUUID(),
    email = `${randomUUID()}@example.org`;
  let nonce;
  t.mock.method(OAuth2Client.prototype, "getToken", async ({ codeVerifier }) => {
    assert(codeVerifier.length >= 43);
    return { tokens: { id_token: "example" } };
  });
  t.mock.method(OAuth2Client.prototype, "verifyIdToken", async ({ audience }) => {
    assert.equal(audience, process.env.GOOGLE_CLIENT_ID);
    return {
      getPayload: () => ({ sub: uid, email, email_verified: true, nonce, name: "Google Tester" }),
    };
  });
  const options = await (await fetch(`${base}/options`)).json();
  assert.equal(options.google, true);
  assert.equal(options.passwords, false);
  assert.equal(options.registration, false);
  assert.equal(options.phone, "off");
  assert.equal(
    (
      await fetch(`${base}/phone/start`, {
        method: "POST",
        headers: { "content-type": "application/json", "X-Outlay": "native" },
        body: JSON.stringify({ phone: "+12025550100" }),
      })
    ).status,
    403,
  );
  const start = async (q = "") => {
    const r = await fetch(`${base}/google/start${q}`, { redirect: "manual" });
    assert.equal(r.status, 302);
    const url = new URL(r.headers.get("location"));
    assert.equal(url.hostname, "accounts.google.com");
    const params = url.searchParams;
    assert.equal(params.get("code_challenge_method"), "S256");
    assert.equal(params.get("scope"), "openid email profile");
    nonce = params.get("nonce");
    const cookie = r.headers.get("set-cookie").split(";")[0];
    return (c = cookie) =>
      fetch(`${base}/google/callback?code=code&state=${params.get("state")}`, {
        headers: { cookie: c },
        redirect: "manual",
      });
  };
  const fail = await start();
  nonce = "incorrect";
  assert.equal((await fail()).status, 401);
  const enter = await start();
  assert.equal((await enter("")).status, 403);
  const web = await enter();
  assert.equal(web.status, 303);
  assert.equal((await enter()).status, 403);
  const cookie = web.headers.getSetCookie().at(-1).split(";")[0];
  const identity = await (await fetch(`${base}/me`, { headers: { cookie } })).json();
  assert.equal(identity.google, true);
  const verifier = randomBytes(32).toString("hex");
  const phone = await start(`?device=${digest(verifier)}`);
  const answer = await phone();
  const code = (await answer.text()).split("\n").at(-1);
  const post = (path, data, token) =>
    fetch(base + path, {
      method: path === "/account" ? "DELETE" : "POST",
      headers: {
        "content-type": "application/json",
        "X-Outlay": "native",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(data),
    });
  assert.equal((await post("/google/mobile", { code, verifier: "b".repeat(64) })).status, 401);
  const native = await (await post("/google/mobile", { code, verifier })).json();
  assert.equal(native.id, identity.id);
  assert.equal((await post("/google/mobile", { code, verifier })).status, 401);
  assert.equal((await post("/account", { password: "DELETE" }, native.token)).status, 200);
  assert.equal((await fetch(`${base}/me`, { headers: { cookie } })).status, 401);
});
