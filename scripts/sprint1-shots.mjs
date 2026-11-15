import { chromium } from "playwright-core";

const base = "http://127.0.0.1:3847";
const out = "/opt/cursor/artifacts";
const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome-stable",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });

const shots = [
  ["sprint1-workbench.png", "/"],
  ["sprint1-inventory.png", "/inventory"],
  ["sprint1-receipt-form.png", "/inventory/receipts/new"],
  ["sprint1-movements.png", "/inventory/movements"],
];

for (const [name, path] of shots) {
  await page.goto(base + path, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/${name}`, fullPage: true });
  console.log("saved", name);
}

await page.goto(base + "/inventory", { waitUntil: "networkidle" });
const lot = page.locator('a[href^="/inventory/green-lots/"]').first();
if (await lot.count()) {
  await lot.click();
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  await page.screenshot({
    path: `${out}/sprint1-lot-detail.png`,
    fullPage: true,
  });
  console.log("saved sprint1-lot-detail.png");
}

await page.setViewportSize({ width: 390, height: 844 });
await page.goto(base + "/", { waitUntil: "networkidle" });
await page.waitForTimeout(500);
await page.screenshot({
  path: `${out}/sprint1-workbench-mobile.png`,
  fullPage: true,
});
console.log("saved sprint1-workbench-mobile.png");

await browser.close();
