import { chromium } from "playwright-core";
import { DatabaseSync } from "node:sqlite";

const sqlitePath = process.env.SQLITE_PATH ?? "/tmp/ui-accept.sqlite";
const base = process.env.ACCEPT_BASE ?? "http://127.0.0.1:3847";

function eventCount() {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  const row = db.prepare(`SELECT COUNT(*) AS c FROM roast_batch_events`).get();
  db.close();
  return Number(row.c);
}

const before = eventCount();
const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome-stable",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(`${base}/production/roasts/new`, { waitUntil: "domcontentloaded" });
await page.waitForFunction(() => {
  const button = [...document.querySelectorAll("button")].find((item) =>
    item.textContent?.includes("创建台账草稿"),
  );
  return button && !button.disabled;
});
await page.locator("select").nth(0).selectOption({ label: "乙豆 · LOT-B" });
await page.getByLabel("计划（kg）").first().fill("0.5");
await page.getByRole("checkbox", { name: /我了解/ }).check();
await page.getByRole("button", { name: "领料并开始" }).click();
await page.waitForURL(/\/production\/roasts\/(?!new)/);
await page.route("**/api/roast-batches/**/events", async (route) => {
  await route.fetch();
  await route.abort();
});
await page.getByRole("button", { name: "入豆", exact: true }).click();
await page.getByText(/无法确认|已经有|已重新读取|已记/).first().waitFor();
const text = await page.locator("body").innerText();
const after = eventCount();
const recorded = await page.getByRole("button", { name: "入豆已记" }).count();
if (recorded === 1) {
  await page.getByRole("button", { name: "入豆已记" }).click({ force: true }).catch(() => {});
}
const afterClick = eventCount();
console.log(JSON.stringify({
  before,
  after,
  afterClick,
  recorded,
  mentioned: text.includes("不要再点") || text.includes("不要连点") || recorded === 1,
}));
await page.screenshot({ path: "artifacts/screenshots/accept/event-abort-1440.png" });
await browser.close();
if (after !== before + 1 || afterClick !== after) process.exit(1);
