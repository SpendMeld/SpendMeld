// Run after sh scripts/demo-pair.sh up. Only the two loopback test sites are used.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
const local = "http://localhost:8080",
  remote = "http://127.0.0.1:8081";
for (const [origin, alternate, mode] of [
  [local, remote, "local"],
  [remote, local, "remote"],
]) {
  const config = await (await fetch(`${origin}/api/options`, { redirect: "error" })).json();
  assert.deepEqual(config.workspace, { mode, alternate });
  assert.ok(config.registration);
}
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
});
const page = await browser.newPage();
page.setDefaultTimeout(8000);
const toggle = page.getByRole("switch", { name: "Use remote database" });
const email = `${randomUUID()}@example.org`,
  password = randomUUID();
const click = (name) => page.getByRole("button", { name, exact: true }).click();
async function create(name) {
  await click("Create account");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await click("Create account");
  await page.getByText("Net savings").waitFor();
  const account = await page.evaluate(async () => (await fetch("/api/me")).json());
  assert.equal(account.name, name);
  return account.id;
}
try {
  await page.goto(local);
  assert.equal(await toggle.isChecked(), false);
  await toggle.click();
  await page.waitForURL(`${remote}/`);
  assert.equal(await toggle.isChecked(), true);
  const first = await create("Remote tester");
  await page.goto(local);
  assert.equal(await toggle.isChecked(), false);
  const second = await create("Local tester");
  assert.notEqual(first, second);
  await page.getByRole("button", { name: /Account settings/ }).click();
  await click("Sign out");
  await toggle.click();
  await page.waitForURL(`${remote}/`);
  await page.getByRole("button", { name: /Account settings.*Remote tester/ }).click();
  await click("Sign out");
  await toggle.click();
  await page.waitForURL(`${local}/`);
  assert.equal(await toggle.isChecked(), false);
  console.log(
    "Both directions passed. Matching emails have different account IDs and isolated sessions.",
  );
} finally {
  await browser.close();
}
