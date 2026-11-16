import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const base = "http://127.0.0.1:3847";
const out = "/opt/cursor/artifacts/r7b";
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome-stable",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function shot(page, file) {
  const buf = await page.screenshot({ fullPage: false, type: "png" });
  fs.writeFileSync(path.join(out, file), buf);
  console.log("ok", file);
}

{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base + "/production/flow", {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  await page.waitForTimeout(1800);
  await shot(page, "flow-1440.png");

  await page.click('[data-testid="select-hold-path"]');
  await page.waitForTimeout(1000);
  await shot(page, "flow-1440-hold-selected.png");
  await page.close();
}

{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(base + "/production/flow", {
    waitUntil: "networkidle",
    timeout: 60000,
  });
  await page.waitForTimeout(1200);
  await shot(page, "flow-390.png");

  await page.click('[data-stage-id="quarantine"]');
  await page.waitForTimeout(500);
  const detail = page.locator('[data-testid="flow-mobile-detail"]');
  await detail.waitFor({ state: "visible", timeout: 5000 });
  await detail.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  await shot(page, "flow-390-detail.png");
  await page.close();
}

await browser.close();
console.log("done");
