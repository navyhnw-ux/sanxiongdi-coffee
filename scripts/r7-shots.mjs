import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const base = "http://127.0.0.1:3847";
const out = "/opt/cursor/artifacts/r7";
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

// flow 1440
{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base + "/production/flow", {
    waitUntil: "domcontentloaded",
    timeout: 60000,
  });
  await page.waitForTimeout(1500);
  await shot(page, "flow-1440.png");

  await page.click('[data-testid="select-hold-path"]');
  await page.waitForTimeout(800);
  await shot(page, "flow-1440-hold-selected.png");
  await page.close();
}

// flow 390
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(base + "/production/flow", {
    waitUntil: "domcontentloaded",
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

/** Temporary Urbanist + orange preview — not committed sitewide */
const previewCss = `
  :root { --accent-orange:#c45c26; --accent-orange-bg:#f6e6dc; --accent-orange-bar:#e07a3a; }
  h1, h2, .text-xl.font-semibold, .text-lg.font-semibold {
    font-family: Urbanist, "PingFang SC", "Microsoft YaHei", system-ui, sans-serif !important;
    font-weight: 300 !important;
    letter-spacing: -0.02em;
  }
  [class*="StatusChip"], .inline-flex.h-6.items-center.rounded {
    background: var(--accent-orange-bg) !important;
    color: var(--accent-orange) !important;
  }
`;

async function previewPage(route, file) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(base + route, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.addStyleTag({
    content:
      '@import url("https://fonts.googleapis.com/css2?family=Urbanist:wght@200;300;400&display=swap");' +
      previewCss,
  });
  await page.waitForTimeout(1200);
  await shot(page, file);
  await page.close();
}

try {
  await previewPage("/", "preview-workbench-urbanist-orange.png");
  await previewPage("/inventory", "preview-inventory-urbanist-orange.png");
} catch (e) {
  console.error("preview skipped", e.message);
}

await browser.close();
console.log("done");
