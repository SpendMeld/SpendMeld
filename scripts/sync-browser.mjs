// Simulate Auth and Realtime only. Use real PostgreSQL RPCs and isolated vaults.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import { resolve, sep } from "node:path";
let root = resolve(process.env.SOURCE_BUILD);
const gateway = "https://relay.test";
const local = `http://127.0.0.1:${process.env.PORT}`;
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
    if (u.origin === gateway) {
      // Forward to the real loopback gateway without handling credentials here.
      try {
        const response = await route.fetch({ url: local + u.pathname, timeout: 28000 });
        return await route.fulfill({ response });
      } catch {
        // A reload or vault lock cancels any pending watch. Never log headers.
        if (u.pathname !== "/v1/watch") errors.push("Gateway request failed");
        return route.abort().catch(() => {});
      }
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
  async function reopen() {
    await page.reload();
    if (await page.getByRole("button", { name: "Continue to vault" }).count())
      await click("Continue to vault");
    await fill("Passphrase", pass);
    await click("Unlock vault");
    await wait("Net savings");
    await click("Split bills");
    await click("Open groups");
  }
  return { page, click, field, wait, fill, id, reopen };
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
  const address = (db) =>
    `postgresql://${process.env.PGUSER}:${process.env.PGPASSWORD}@${process.env.PGHOST}:${process.env.PGPORT}/${db}`;
  function migrate(apply, expectError) {
    const result = spawnSync(
      process.execPath,
      ["deploy/relay/migrate.mjs", ...(apply ? ["--apply"] : [])],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          SYNC_URL: gateway,
          SOURCE_DATABASE_URL: address("source_fixture"),
          TARGET_DATABASE_URL: address("relay_fixture"),
        },
      },
    );
    if (expectError) {
      assert.notEqual(result.status, 0);
      assert.ok(result.stderr.includes(expectError), result.stderr);
    } else assert.equal(result.status, 0, result.stderr);
  }
  for (const d of [a, b]) {
    await d.page.getByText("Move to a self-hosted relay").click();
    await d.click("Prepare this device");
    await d.fill("New HTTPS relay URL", gateway);
    await d.page.locator("dialog button[type=submit]").click();
    await d.page.getByText(/Prepared for https:/).waitFor();
    if (d === a) migrate(false, "Prepare every active device");
  }
  migrate(false);
  migrate(true, "Freeze both source RPCs");
  for (const d of [a, b]) await d.click("Close groups");
  sql("revoke execute on function public.sm_groups(jsonb),public.sm_sync(jsonb) from authenticated");
  migrate(true);
  migrate(true, "freshly initialized");
  root = resolve("apps/web/dist-sync");
  for (const d of [a, b]) {
    await d.reopen();
    await d.click("Switch relay");
    await d.wait("Taxi · INR 450.00");
    await d.page.getByText(/Self-hosted · Up to date/).waitFor();
  }
  await b.wait("Owes INR 225.00");
  await b.click("Add expense");
  await b.fill("Expense", "Lunch");
  await b.fill("Amount · INR", "150");
  await b.page.locator("dialog button[type=submit]").click();
  await a.wait("Lunch · INR 150.00");
  await a.reopen();
  await a.wait("Taxi · INR 450.00");
  await a.wait("Lunch · INR 150.00");
  assert.deepEqual(errors, []);
  console.log(
    "PASS · two browser vaults, invite, live split, migration safeguards, history and post-move delivery",
  );
} catch (e) {
  console.error(errors);
  throw e;
} finally {
  await Promise.all(
    browser
      .contexts()
      .flatMap((context) => context.pages())
      .map((page) => page.unrouteAll({ behavior: "ignoreErrors" })),
  );
  await browser.close();
}
