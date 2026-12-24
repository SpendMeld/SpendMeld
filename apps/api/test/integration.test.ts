import { postDue } from "../src/schedules.js";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { app } from "../src/app.js";
import { db } from "../src/db.js";
import { origin } from "../src/auth.js";
test("ledger permissions, conservation and settlement lifecycle", async (t) => {
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await db.end();
  });
  await once(server, "listening");
  const addr = server.address();
  assert(addr && typeof addr === "object");
  const base = `http://127.0.0.1:${addr.port}/api`;
  let currency = "INR";
  function client() {
    let cookie = "";
    return async (
      path: string,
      body?: unknown,
      status = 200,
      method = body ? "POST" : "GET",
      source = origin,
    ) => {
      const response = await fetch(base + path, {
        method,
        headers: {
          cookie,
          "X-Currency": currency,
          "content-type": "application/json",
          origin: source,
          "X-Outlay": "1",
        },
        body: JSON.stringify(body),
      });
      const raw = await response.text();
      assert.equal(response.status, status, `${path} ${raw}`);
      cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      return path.startsWith("/export") ? raw : JSON.parse(raw);
    };
  }
  const a = client(),
    b = client(),
    outsider = client();
  await a("/me", undefined, 401);
  const credentials = { email: `${randomUUID()}@example.org`, password: randomUUID() };
  await a("/register", { ...credentials, name: "Ana" }, 403, "POST", "https://wrong.example");
  const ana = await a("/register", { ...credentials, name: "Ana" });
  const ben = await b("/register", {
    ...credentials,
    email: `${randomUUID()}@example.org`,
    name: "Ben",
  });
  const stranger = await outsider("/register", {
    ...credentials,
    email: `${randomUUID()}@example.org`,
    name: "Cid",
  });
  const group = await a("/groups", { name: "Flat" }, 201);
  const root = `/groups/${group.id}`;
  await outsider(root, undefined, 404);
  const invite = await a(`${root}/invite`, {});
  await b("/groups/join", invite);
  await outsider("/groups/join", invite, 404);
  await b(`${root}/invite`, {}, 404);
  const item = {
    title: "=test",
    amount: 12345,
    day: "2026-01-14",
    category: "Food",
    requestId: randomUUID(),
    kind: "expense",
  };
  const personal = await a("/entries", item, 201);
  await a("/entries", item, 409);
  await b(`/entries/${personal.id}`, {}, 404, "DELETE");
  await a("/budgets", { month: "2026-01", category: "Food", amount: 20000 }, 200, "PUT");
  const parts = [
    { uid: ana.id, value: 1 },
    { uid: ben.id, value: 1 },
  ];
  const bill = { ...item, requestId: randomUUID(), amount: 10000, group: group.id };
  await a(
    "/entries",
    { ...bill, split: { method: "equal", parts: [{ uid: stranger.id, value: 1 }] } },
    400,
  );
  await outsider("/entries", { ...bill, split: { method: "equal", parts } }, 404);
  await a("/entries", { ...bill, split: { method: "equal", parts } }, 201);
  const report = "/report?month=2026-01";
  assert.deepEqual((await a(report)).categories, [{ category: "Food", spent: 17345, budget: 20000 }]);
  assert.equal((await b(report)).trend.at(-1).spent, 5000);
  assert.equal((await outsider(report)).categories.length, 0);
  assert.match(await a("/export?month=2026-01"), /"'=test"/);
  const pay = { requestId: randomUUID(), to: ana.id, amount: 5000 };
  await b(`${root}/pay`, { ...pay, amount: 5001 }, 409);
  const payment = await b(`${root}/pay`, pay, 201);
  const decision = { entry: payment.id, accept: true };
  await b(`${root}/decision`, decision, 404);
  assert.equal((await b(root)).transfers.length, 1);
  await a(`${root}/decision`, decision);
  await a(`${root}/decision`, decision, 404);
  assert.equal((await a(root)).transfers.length, 0);
  assert.equal((await b(report)).trend.at(-1).spent, 5000);
  await a(`/entries/${personal.id}`, {}, 200, "DELETE");
  assert.equal((await a(report)).trend.at(-1).spent, 5000);
  const otherSession = client();
  await otherSession("/login", credentials);
  const next = randomUUID();
  await a("/account/password", { current: randomUUID(), next }, 403);
  await a("/account/password", { current: credentials.password, next });
  await otherSession("/me", undefined, 401);
  await otherSession("/login", credentials, 401);
  credentials.password = next;
  await a("/account/profile", { name: "Ana Test" });
  assert.equal((await a("/me")).name, "Ana Test");
  await a("/account/profile", { name: "Ana" });
  await a("/logout", { all: true });
  await a("/me", undefined, 401);
  await a("/login", credentials);
  assert.equal((await a("/me")).id, ana.id);
  const schedule = await a(
    "/entries",
    { ...item, kind: "income", day: "2192-01-31", requestId: randomUUID(), monthly: true },
    201,
  );
  await b(`/schedules/${schedule.id}`, {}, 200, "DELETE");
  await Promise.all([postDue("2192-02-29"), postDue("2192-02-29")]);
  assert.equal((await a("/schedules"))[0].due, "2192-03-31");
  assert.equal((await a("/report?month=2192-02")).trend.at(-1).income, 12345);
  await a(`/schedules/${schedule.id}`, {}, 200, "DELETE");
  assert.equal((await a("/schedules")).length, 0);
  const account = await a("/wallets", { name: "Main", kind: "Bank", opening: 50000 }, 201);
  const second = await a("/wallets", { name: "Cash", kind: "Cash", opening: 0 }, 201);
  const tx = { src: account.id, dst: second.id, amount: 1000, day: item.day, requestId: randomUUID() };
  await b("/transfers", tx, 404);
  await a("/transfers", tx, 201);
  await a("/transfers", tx, 409);
  const extra = {
    ...item,
    requestId: randomUUID(),
    wallet: account.id,
    note: "Private",
    tags: "trial",
    subcategory: "Lunch",
  };
  await b("/entries", extra, 404);
  const posted = await a("/entries", extra, 201);
  await b("/templates", { source: posted.id }, 404);
  await a("/templates", { source: posted.id }, 201);
  assert.equal((await a("/templates"))[0].note, "Private");
  assert.equal((await a("/wallets")).find((w: { id: string }) => w.id === account.id).balance, 36655);
  const stmt = await a("/statement?period=2026");
  assert.equal(stmt.transfers.length, 1);
  assert.equal(stmt.entries.length, 2);
  assert.equal(stmt.budgets.length, 1);
  assert.equal((await b("/statement?period=2026-01")).entries.length, 1);
  assert.equal((await b("/statement?period=2026-01")).transfers.length, 0);
  await a("/statement?period=2026-13", undefined, 400);
  const usd = "/statement?period=2026";
  currency = "USD";
  assert.equal((await a(usd)).entries.length, 0);
  assert.equal((await a("/groups")).length, 0);
  await a(root, undefined, 404);
  await a("/entries", { ...extra, requestId: randomUUID() }, 404);
  await a("/entries", { ...item, requestId: randomUUID() }, 201);
  assert.equal((await a(usd)).entries.length, 1);
  assert.equal((await a(report)).trend.at(-1).spent, item.amount);
  await a("/budgets", { month: "2026-01", category: "Food", amount: 22 }, 200, "PUT");
  assert.equal((await a(usd)).budgets[0].amount, 22);
  currency = "BAD";
  await a("/groups", undefined, 400);
  currency = "INR";
  assert.equal((await a(usd)).budgets[0].amount, 20000);
  const more = `/groups/${(await a("/groups", { name: "Trip" }, 201)).id}`;
  await a(`${more}/ask`, { email: ben.email });
  assert.equal((await b("/groups/inbox"))[0].name, "Trip");
  await outsider(`${more}/reply`, { accept: true }, 404);
  await b(`${more}/reply`, { accept: true });
  assert.equal((await b(more)).members.length, 2);
  await b(`${more}/archive`, { archived: true }, 404);
  await a(`${more}/archive`, { archived: true });
  await a(`${more}/invite`, {}, 404);
  await a(`${more}/archive`, { archived: false });
  const two = {
    ...bill,
    requestId: randomUUID(),
    group: more.slice(8),
    contributions: [
      { uid: ana.id, amount: 6000 },
      { uid: ben.id, amount: 4000 },
    ],
    split: {
      method: "adjustment",
      parts: [
        { uid: ana.id, value: 0 },
        { uid: ben.id, value: 1000 },
      ],
    },
  };
  await a("/entries", { ...two, amount: 9999 }, 400);
  await a(
    "/entries",
    { ...two, contributions: [two.contributions[0], { uid: stranger.id, amount: 4000 }] },
    400,
  );
  const shared = await a("/entries", two, 201);
  const summary = await b(more);
  assert.equal(summary.entries[0].contributions.length, 2);
  assert.equal(summary.transfers[0].amount, 1500);
  assert.equal(summary.transfers[0].from, ben.id);
  await a(`${more}/archive`, { archived: true }, 409);
  await a(`/entries/${shared.id}`, {}, 200, "DELETE");
  assert.equal((await a(more)).transfers.length, 0);
  const authTest = await fetch(`${base}/login`, {
    method: "POST",
    headers: { "X-Outlay": "native", "content-type": "application/json" },
    body: JSON.stringify(credentials),
  });
  assert.equal(authTest.status, 200);
  assert.equal(authTest.headers.has("set-cookie"), false);
  const native = await authTest.json();
  assert.equal(
    (
      await fetch(`${base}/me`, {
        headers: { "X-Outlay": "native", authorization: `Bearer ${native.token}` },
      })
    ).status,
    200,
  );
  await a("/account", { password: randomUUID() }, 403, "DELETE");
  await a("/account", { password: credentials.password }, 200, "DELETE");

  await a("/me", undefined, 401);
  await a("/login", credentials, 401);
  assert.equal(
    (await b(root)).members.find((m: { uid: string }) => m.uid === ana.id).name,
    "Former member",
  );
  assert.equal((await b("/groups"))[0].owner, ben.id);
  await a("/register", { ...credentials, name: "New account" });
  assert.equal((await a(report)).categories.length, 0);
  await a(root, undefined, 404);
});
