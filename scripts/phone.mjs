// Local browser tests cannot send a real SMS. Run against a fresh developer DB.
import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import axe from "axe-core";

const origin = process.env.APP_ORIGIN ?? "http://localhost:8080";
assert.match(origin, /^http:\/\/localhost:\d+$/);
const mobile = process.argv.includes("--mobile");
const config = await (await fetch(`${origin}/api/options`)).json();
assert.equal(config.phone, "local", "Start the default local Compose stack first");
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
});
const page = await browser.newPage({
  viewport: mobile ? { width: 390, height: 850 } : { width: 1390, height: 900 },
  reducedMotion: "reduce",
});
page.setDefaultTimeout(9000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const click = (name) => page.getByRole("button", { name, exact: true }).click();
const field = (name) => page.getByLabel(name, { exact: true });
const account = () => page.getByRole("button", { name: /Account settings/ }).click();
const phone = `+120255501${randomInt(10, 44)}`;
async function inspect(label) {
  if (process.env.SCREENSHOTS)
    await page.screenshot({
      path: `${process.env.SCREENSHOTS}/${label}.png`,
      animations: "disabled",
      fullPage: true,
    });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth),
    false,
    label,
  );
  await page.evaluate(axe.source);
  const fails = await page.evaluate(async () =>
    (
      await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
      })
    ).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target.join(" ")).slice(0, 3) })),
  );
  assert.deepEqual(fails, [], `${label} accessibility`);
}
async function readInbox(phone) {
  const response = await fetch("http://localhost:8025/");
  assert.equal(response.headers.get("cache-control"), "no-store");
  const row = (await response.text()).split("\n").find((l) => l.startsWith(`${phone} `));
  assert.ok(row, "Local code should be present");
  const code = row.trim().split(/\s+/)[1];
  assert.match(code, /^\d{6}$/);
  return code;
}
try {
  await page.goto(origin);
  if (mobile) {
    const toggle = page.getByRole("switch", { name: "Use remote database" });
    assert.equal(await toggle.isChecked(), false);
    await inspect("workspace");
    await toggle.click();
    await click("Connect to server");
  }
  await page.getByText("Continue with phone").waitFor();
  if (!mobile)
    assert.equal(await page.getByRole("switch", { name: "Use remote database" }).isChecked(), false);
  await inspect(mobile ? "mobile-login" : "login");
  await click("Continue with phone");
  await field("Phone number").fill("+919999999999");
  await click("Send code");
  await page.getByRole("alert").waitFor();
  await field("Phone number").fill(phone);
  await page.getByLabel(/Display name/).fill("Sam");
  await click("Send code");
  await field("6-digit code").waitFor();
  const sms = await readInbox(phone);
  await inspect(mobile ? "mobile-code" : "code");
  const newTab = page.waitForEvent("popup");
  await page.getByRole("link", { name: /Open local SMS inbox/ }).click();
  const inbox = await newTab;
  await inbox.waitForLoadState("domcontentloaded");
  assert.ok((await inbox.locator("body").innerText()).includes(sms));
  await inbox.close();
  await field("6-digit code").fill(sms === "000000" ? "000001" : "000000");
  await click("Verify and sign in");
  await page.getByText(/Incorrect or expired code/).waitFor();
  await field("6-digit code").fill(sms);
  await click("Verify and sign in");
  await page.getByText("Net savings").waitFor();
  const me = await page.evaluate(async () => (await fetch("/api/me")).json());
  assert.equal(me.phone, phone.slice(-4));
  assert.equal(me.email, null);
  assert.ok(!JSON.stringify(me).includes(phone));
  assert.ok(!(await (await fetch("http://localhost:8025/")).text()).includes(phone));
  assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes(phone));
  assert.equal(me.viaPhone, true);
  if (!mobile) {
    await account();
    await page.getByText(`Verified number ending in ${phone.slice(-4)}`).waitFor();
    await click("Sign out");
    await click("Create account");
    await field("Name").fill("Jordan");
    await field("Email").fill(`${randomUUID()}@example.org`);
    await field("Password").fill(randomUUID());
    await click("Create account");
    await page.getByText("Net savings").waitFor();
    await account();
    await click("Add phone number");
    const linked = `+120255501${randomInt(45, 68)}`;
    await field("Phone number").fill(linked);
    await click("Send code");
    await field("6-digit code").waitFor();
    await field("6-digit code").fill(await readInbox(linked));
    await click("Verify and link number");
    await page.getByText("Phone linked to your account.").waitFor();
    await click("Close");
    await account();
    await page.getByText(`Verified number ending in ${linked.slice(-4)}`).waitFor();
    page.once("dialog", (dialog) => dialog.accept());
    await click("Remove phone sign-in");
    await page.getByText("Phone sign-in removed.").waitFor();
  }
  assert.deepEqual(errors, []);
  console.log(
    `Local phone sign-in passed for ${mobile ? "mobile preview" : "web, including linking and removal"}.`,
  );
} finally {
  await browser.close();
}
