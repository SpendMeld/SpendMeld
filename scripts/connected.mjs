// Chromium bridge contract test. Uses the compiled app UI and a real disposable API.
// Only the Capacitor HTTP bridge is simulated. No real device or production accounts.
import { randomUUID, randomInt } from "node:crypto";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const origin = process.env.APP_ORIGIN ?? "http://localhost:8080";
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
});
const page = await browser.newPage({ viewport: { width: 390, height: 860 } });
page.setDefaultTimeout(8000);
const email = `${randomUUID()}@example.org`,
  password = randomUUID();
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const errors = [];
page.on("pageerror", (err) => errors.push(err.message));
await page.route("**/*", (route) => {
  const url = new URL(route.request().url());
  if (
    url.origin === "https://localhost" &&
    (url.pathname === "/" || /^\/assets\/[a-z0-9_.-]+$/i.test(url.pathname))
  )
    return route.fulfill({
      path: `apps/web/dist-mobile${url.pathname === "/" ? "/index.html" : url.pathname}`,
    });
  errors.push("Unexpected network access");
  return route.abort();
});
await page.exposeFunction("testRequest", async (name, method, options) => {
  assert.equal(name, "CapacitorHttp");
  assert.equal(method, "request");
  assert.equal(options.disableRedirects, true);
  assert.equal(options.headers["X-Outlay"], "native");
  const { origin: host, pathname, search } = new URL(options.url);
  assert.equal(host, "https://outlay.test");
  const response = await fetch(origin + pathname + search, {
    headers: { ...options.headers, Origin: "https://localhost" },
    method: options.method,
    redirect: "manual",
    body: JSON.stringify(options.data),
  });
  return { status: response.status, data: await response.json() };
});
await page.addInitScript(() => {
  window.androidBridge = {};
  window.Capacitor = {
    PluginHeaders: [{ name: "CapacitorHttp", methods: [{ name: "request", rtype: "promise" }] }],
    nativePromise: window.testRequest,
  };
});
try {
  await page.goto("https://localhost/");
  const toggle = page.getByRole("switch", { name: "Use remote database" });
  assert.equal(await toggle.isChecked(), false);
  await toggle.click();
  const server = page.getByLabel("HTTPS server name or IP");
  await server.fill("http://outlay.test");
  await click("Connect to server");
  await page.getByRole("alert").waitFor();
  await server.fill("outlay.test");
  await click("Connect to server");
  await click("Create account");
  await page.getByLabel("Name", { exact: true }).fill("Kiran");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await click("Create account");
  await page.getByText("Net savings").waitFor();
  await click("Add transaction");
  await page.getByLabel("Description").fill("Team lunch");
  await page.getByLabel("Amount (₹)", { exact: true }).fill("645");
  await page.context().setOffline(true);
  await click("Save transaction");
  await page.getByText(/Internet is required/).waitFor();
  await page.context().setOffline(false);
  await click("Save transaction");
  await page.getByText("Team lunch").waitFor();
  await click("More");
  await click("Cards");
  await page.getByText("Private card references").waitFor();
  assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).sort()), [
    "appearance",
    "server",
  ]);
  await page.reload();
  assert.equal(await toggle.isChecked(), false);
  await toggle.click();
  await click("Connect to server");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await click("Sign in");
  await page.getByText("Team lunch").waitFor();
  if (
    /^http:\/\/localhost:\d+$/.test(origin) &&
    (await (await fetch(`${origin}/api/options`)).json()).phone === "local"
  ) {
    await page.reload();
    await toggle.click();
    await click("Connect to server");
    await click("Continue with phone");
    const phone = `+120255501${randomInt(70, 99)}`;
    await page.getByLabel("Phone number").fill(phone);
    await click("Send code");
    const input = page.getByLabel("6-digit code");
    await input.waitFor();
    const message = (await (await fetch("http://localhost:8025/")).text())
      .split("\n")
      .find((s) => s.startsWith(`${phone} `));
    assert.ok(message);
    await input.fill(message.split(/\s+/)[1]);
    await click("Verify and sign in");
    await page.getByText("Net savings").waitFor();
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).sort()), [
      "appearance",
      "server",
    ]);
    console.log("Mobile OTP exchange passed.");
  }
  assert.deepEqual(errors, []);
  console.log(
    "Connected mobile bridge test passed with online ledger, connection loss and session restart.",
  );
} catch (e) {
  console.log(errors, (await page.locator("body").innerText()).slice(-560));
  throw e;
} finally {
  await browser.close();
}
