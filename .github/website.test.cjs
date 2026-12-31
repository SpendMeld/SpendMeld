const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { chromium } = require("playwright-core");

async function check(browser, width, reducedMotion) {
  const page = await browser.newPage({ viewport: { width, height: 860 }, reducedMotion });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.goto(pathToFileURL("website/index.html").href);
  const reduced = reducedMotion === "reduce";
  if (!reduced) {
    await page.waitForFunction(() => document.querySelector(".coin-field").style.getPropertyValue("--progress"));
  }
  const transform = () => page.locator(".coin-violet").evaluate(el => getComputedStyle(el).transform);
  const initial = await transform();
  await page.evaluate(() => window.scrollTo({ top: 290, behavior: "instant" }));
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(initial === await transform(), reduced, "Scroll motion preference");
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].every(a => document.querySelector(a.hash))));
  const bill = page.locator("#bill"), people = page.locator("#people");
  const output = () => page.locator("#shares").innerText();
  await bill.fill("100");
  assert.equal(await output(), "1 × ₹33.34 + 2 × ₹33.33");
  await people.fill("0");
  assert.match(await output(), /Choose/);
  await people.fill("4");
  await bill.fill("123.80");
  assert.equal(await output(), "₹30.95 each");
  await bill.fill("-10");
  assert.match(await output(), /positive/);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  if (await page.locator(".menu-toggle").isVisible()) {
    await page.locator(".menu-toggle").click();
    await page.locator('nav a[href="#help"]').click();
    assert.equal(await page.locator(".menu-toggle").getAttribute("aria-expanded"), "false");
    await page.locator(".menu-toggle").click();
  }
  await page.locator('nav a[href="./compare.html"]').click();
  await page.waitForURL("**/compare.html");
  assert.equal(await page.locator('nav [aria-current="page"]').innerText(), "Compare");
  assert.equal(await page.locator("tbody tr").count(), 6);
  assert.doesNotMatch(await page.locator("main").innerText(), /AI finance/i);
  const upi = page.locator("tbody tr").filter({ hasText: "UPI QR" }).locator("td").first();
  assert.equal(await upi.innerText(), "In development");
  assert.ok(await upi.locator(".in-development").evaluate(el =>
    el.offsetHeight <= 2 * parseFloat(getComputedStyle(el).lineHeight) + 10
  ), "Payment status should fit on two lines");
  const apps = ["Splitwise", "Tricount", "YNAB"];
  const headers = () => page.locator("thead th:visible").allInnerTexts();
  if (width <= 780) {
    for (const app of apps) {
      await page.locator(".compare-picker label").filter({ hasText: app }).click();
      assert.deepEqual(await headers(), ["Feature", "SpendMeld", app]);
      assert.equal(await page.locator("tbody td:visible").count(), 12);
    }
  } else {
    assert.deepEqual(await headers(), ["Feature", "SpendMeld", ...apps]);
  }
  assert.ok(await page.locator(".compare-card").evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
  await page.locator(".site-header .brand").click();
  await page.waitForURL("**/index.html");
  assert.match(await page.locator("details").filter({ hasText: "UPI QR" }).textContent(), /in development/);
  assert.deepEqual(errors, []);
  console.log("Passed", width, reducedMotion);
  await page.close();
}

(async () => {
  const browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: "chrome" });
  try {
    for (const width of [320, 390, 768, 1024, 1440]) await check(browser, width, "no-preference");
    await check(browser, 390, "reduce");
  } finally {
    await browser.close();
  }
})();
