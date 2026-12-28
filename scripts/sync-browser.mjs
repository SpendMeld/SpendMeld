// Simulate Auth and Realtime only. Use real PostgreSQL RPCs and isolated vaults.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import { resolve, sep } from "node:path";
const root = resolve("apps/web/dist-sync");
const origin = "https://spendmeld.test";
const relay = "https://localexample.supabase.co";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, headless: true });
const channels = new Map();
const errors = [];
function sql(statement) {
  return execFileSync("psql", ["-XqAt", "-v", "ON_ERROR_STOP=1", "-c", statement], {
    encoding: "utf8",
  }).trim();
}
function frame({ topic, ref, event, payload, join_ref }) {
  return JSON.stringify([join_ref, ref, topic, event, payload]);
}
function wake(id) {
  const connection = channels.get(id);
  if (!connection) return;
  const { socket, topic } = connection;
  socket.send(
    frame({
      topic,
      event: "postgres_changes",
      ref: null,
      payload: {
        ids: [1],
        data: {
          schema: "public",
          table: "sm_wakes",
          type: "UPDATE",
          commit_timestamp: new Date().toISOString(),
          columns: [],
          record: { recipient: id, stamp: randomUUID() },
          old_record: {},
          errors: null,
        },
      },
    }),
  );
}
async function start(name, width) {
  const page = await browser.newPage({ viewport: { width, height: 880 } });
  const id = randomUUID();
  sql(`insert into auth.users values('${id}')`);
  const user = {
    id,
    aud: "authenticated",
    role: "authenticated",
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
    is_anonymous: true,
  };
  const encode = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const token = [
    encode({ alg: "HS256", typ: "JWT" }),
    encode({ ...user, sub: id, exp: Math.floor(Date.now() / 1000) + 3600 }),
    "local",
  ].join(".");
  page.setDefaultTimeout(9000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.routeWebSocket(/^wss:\/\/localexample\.supabase\.co\/realtime\/v1\/websocket/, (socket) => {
    socket.onMessage((raw) => {
      const [join_ref, ref, topic, event, payload] = JSON.parse(raw.toString());
      let response = {};
      if (event === "phx_join") {
        const filters = payload.config.postgres_changes;
        assert.equal(filters[0].filter, `recipient=eq.${id}`);
        response = { postgres_changes: filters.map((f) => ({ ...f, id: 1 })) };
        channels.set(id, { socket, topic });
      }
      if (event === "phx_leave") channels.delete(id);
      socket.send(
        frame({
          event: "phx_reply",
          ref,
          topic,
          join_ref,
          payload: { status: "ok", response },
        }),
      );
    });
  });
  await page.route("**/*", async (route) => {
    const req = route.request(),
      u = new URL(req.url());
    if (u.origin === origin) {
      const path = resolve(root, `.${u.pathname === "/" ? "/index.html" : u.pathname}`);
      if (!path.startsWith(root + sep)) return route.abort();
      return route.fulfill({ path });
    }
    if (u.origin !== relay) return route.abort();
    const headers = {
      "access-control-allow-origin": origin,
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "POST, GET, OPTIONS",
    };
    if (req.method() === "OPTIONS") return route.fulfill({ headers, status: 204 });
    if (u.pathname === "/auth/v1/signup")
      return route.fulfill({
        headers,
        json: {
          access_token: token,
          token_type: "bearer",
          expires_in: 3600,
          refresh_token: randomUUID(),
          user,
        },
      });
    const fn = u.pathname.split("/").pop();
    if (!["sm_groups", "sm_sync"].includes(fn) || req.headers().authorization !== `Bearer ${token}`) {
      errors.push(`Unexpected request ${u.pathname}`);
      return route.abort();
    }
    const cmd = req.postDataJSON().cmd;
    const value = sql(
      `set role authenticated; set sm.test_user='${id}'; select public.${fn}('${JSON.stringify(cmd).replaceAll("'", "''")}'::jsonb)`,
    );
    await route.fulfill({ headers, json: JSON.parse(value) });
    if (fn === "sm_groups" || cmd.push.length) {
      for (const other of channels.keys()) if (other !== id) wake(other);
    }
  });
  const click = (label) => page.getByRole("button", { name: label, exact: true }).click();
  const field = (label) => page.getByLabel(label, { exact: true });
  const fill = (label, value) => field(label).fill(value);
  const wait = (text) => page.getByText(text, { exact: true }).first().waitFor();
  await page.goto(origin);
  await click("Continue to vault");
  await fill("Your name", name);
  const pass = randomUUID();
  await fill("Passphrase", pass);
  await fill("Confirm passphrase", pass);
  await click("Create vault");
  await wait("Net savings");
  await click("Split bills");
  await click("Open groups");
  return { page, click, field, wait, fill, id };
}
try {
  const a = await start("Maya", 1200);
  const b = await start("Riya", 375);
  await a.click("Create group");
  await a.fill("Group name", "Goa");
  await a.page.locator("dialog button[type=submit]").click();
  await a.click("Invite");
  const invite = await a.field("Invitation").inputValue();
  assert.ok(invite.startsWith("SM1."));
  await b.click("Join group");
  await b.fill("Paste invitation", invite);
  await b.page.locator("dialog button[type=submit]").click();
  await a.wait("Codes match");
  const check = await a.page.locator(".sync .notice strong").innerText();
  await b.wait(`Waiting for approval · Compare ${check} with the owner.`);
  await a.click("Codes match");
  await a.click("Approve member");
  await b.wait("Goa · INR");
  await a.click("Add expense");
  await a.fill("Expense", "Taxi");
  await a.fill("Amount · INR", "450");
  await a.page.locator("dialog button[type=submit]").click();
  await b.wait("Taxi · INR 450.00");
  await b.wait("Owes INR 225.00");
  assert.equal(channels.size, 2);
  assert.deepEqual(errors, []);
  console.log("PASS · two browser vaults, invite, approval, automatic delivery and equal split");
} catch (e) {
  console.error(errors);
  throw e;
} finally {
  await browser.close();
}
