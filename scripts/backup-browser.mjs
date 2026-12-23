// Local, disposable database only. Supply a new random admin UUID to both API and test.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import axe from "axe-core";
import pg from "pg";
const origin = process.env.APP_ORIGIN;
const id = process.env.BACKUP_ADMIN_ID;
assert.match(origin, /^http:\/\/localhost:\d+$/);
assert.match(id, /^[0-9a-f-]{36}$/);
assert.equal(process.env.PGHOST, "127.0.0.1");
assert.equal(process.env.DATABASE_URL, undefined);
const db = new pg.Client();
await db.connect();
const raw = randomBytes(32).toString("base64url");
const digest = createHash("sha256").update(raw).digest("hex");
const tick = () =>
  execFileSync(process.execPath, ["apps/api/dist/backup-worker.js", "tick"], {
    encoding: "utf8",
  }).trim();
let browser;
try {
  assert.equal((await db.query("SELECT 1 FROM backup_runs")).rowCount, 0);
  assert.equal(
    (await db.query("SELECT 1 FROM backup_settings WHERE enabled OR requested_at IS NOT NULL")).rowCount,
    0,
  );
  await db.query("INSERT INTO users(id,name,email,hash) VALUES ($1,'Asha',$2,'')", [
    id,
    `${id}@example.org`,
  ]);
  await db.query("INSERT INTO sessions(digest,uid,expires) VALUES($1,$2,now()+interval '20 minutes')", [
    digest,
    id,
  ]);
  assert.equal(tick(), "idle");
  browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
  });
  const page = await browser.newPage({
    viewport: { width: 1360, height: 930 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page
    .context()
    .addCookies([{ url: origin, name: "outlay", value: raw, httpOnly: true, sameSite: "Strict" }]);
  const button = (name) => page.getByRole("button", { name, exact: true }).click();
  const wait = (text) => page.getByText(text, { exact: true }).first().waitFor();
  const toggle = page.getByRole("switch", { name: "Automatic backups" });
  const panel = async () => {
    await page.goto(origin);
    await page.getByRole("button", { name: /Account settings/ }).click();
    await page.getByText("Database backups", { exact: true }).click();
    await wait("Worker online");
  };
  async function inspect(label) {
    if (process.env.SCREENSHOTS)
      await page.screenshot({ path: `${process.env.SCREENSHOTS}/${label}.png`, animations: "disabled" });
    assert.equal(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth > innerWidth ||
          [...document.querySelectorAll(".backup-panel")].some((el) => el.scrollWidth > el.clientWidth),
      ),
      false,
    );
    await page.evaluate(axe.source);
    const errors = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
        })
      ).violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
    );
    assert.deepEqual(errors, []);
  }
  await panel();
  assert.equal(await toggle.getAttribute("aria-checked"), "false");
  assert.equal(await page.getByLabel("Backup time").count(), 0);
  await toggle.click();
  await page.getByLabel("Repeat").selectOption("5");
  await page.getByLabel("Backup time").fill("04:35");
  await page.getByLabel("Timezone").fill("Europe/London");
  await button("Save schedule");
  await wait("Schedule saved.");
  await wait("35 4 * * 5");
  await inspect("backup-desktop");
  await page.setViewportSize({ width: 375, height: 812 });
  await panel();
  assert.equal(await page.getByLabel("Timezone").inputValue(), "Europe/London");
  assert.equal(await page.getByLabel("Backup time").inputValue(), "04:35");
  await inspect("backup-mobile");
  await toggle.click();
  await button("Disable schedule");
  await wait("Automatic backups are off.");
  await button("Back up now");
  await wait("Queued");
  assert.match(tick(), /\.dump\.age$/);
  await button("Refresh status");
  await wait("succeeded");
  await inspect("backup-manual");
  assert.deepEqual(errors, []);
  console.info(
    "Admin schedule, persistence, disable, manual archive and accessible desktop and phone layouts passed",
  );
} finally {
  await browser?.close();
  await db.query("DELETE FROM sessions WHERE digest=$1", [digest]);
  await db.end();
}
