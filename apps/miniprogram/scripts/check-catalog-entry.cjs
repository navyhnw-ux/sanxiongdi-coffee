// Serve an isolated H5 build on loopback. All API calls are deliberately blocked.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { mkdirSync } = require("node:fs");
const out = process.argv[2];
const port = Number(process.argv[3]);
assert(out && Number.isInteger(port) && port > 0 && port <= 65535);
mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await Promise.all([360, 390, 430].map(async width => {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        deviceScaleFactor: 1.5, isMobile: true,
        ...(width === 390 ? { recordVideo: { dir: out, size: { width, height: 844 } } } : {}),
      });
      page.setDefaultTimeout(10000);
      try {
        await page.route("**/api/**", route => route.abort());
        await page.goto("http://127.0.0.1:" + port);
        await page.locator(".home-page .error").first().waitFor();
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
        const categories = page.locator(".season-index");
        assert.equal(await categories.count(), 1);
        assert.doesNotMatch(await categories.innerText(), /[0-9]/);
        await page.screenshot({ path: out + "/home-" + width + ".png" });
        await categories.getByText("盲盒", { exact: true }).click();
        await page.waitForURL("**/#/pages/catalog/index");
        await page.getByText("1 支", { exact: true }).first().waitFor();
        assert.match(await page.locator("body").innerText(), /菜单已确认 · 未开售/);
        await page.screenshot({ path: out + "/blind-" + width + ".png" });
        console.log("PASS offline catalog and unavailable blind box", width);
      } finally {
        await page.close();
      }
    }));
  } finally {
    await browser.close();
  }
})();
