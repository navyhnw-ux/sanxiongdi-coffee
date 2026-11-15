import { chromium } from "playwright-core";
import fs from "node:fs";

const base = "http://127.0.0.1:3847";
const out = "/opt/cursor/artifacts";
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome-stable",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

async function shot(page, name) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/${name}`, fullPage: false });
  console.log("saved", name);
}

const desktop = await browser.newPage({
  viewport: { width: 1280, height: 900 },
});
await desktop.goto(base + "/login", { waitUntil: "networkidle" });
await shot(desktop, "supabase-login-desktop.png");
await desktop.goto(base + "/", { waitUntil: "networkidle" });
await shot(desktop, "supabase-workbench-local.png");
await desktop.goto(base + "/inventory", { waitUntil: "networkidle" });
await shot(desktop, "supabase-inventory-local.png");

const mobile = await browser.newPage({
  viewport: { width: 390, height: 844 },
});
await mobile.goto(base + "/login", { waitUntil: "networkidle" });
await shot(mobile, "supabase-login-mobile.png");
await mobile.goto(base + "/inventory", { waitUntil: "networkidle" });
await shot(mobile, "supabase-inventory-mobile.png");

await browser.close();
console.log("done — local SQLite fallback (no cloud credentials in this environment)");
