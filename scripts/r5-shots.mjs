import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const base = "http://127.0.0.1:3847";
const outDocs = path.join(process.cwd(), "docs/screenshots/r5");
const outArt = "/opt/cursor/artifacts/r5";
fs.mkdirSync(outDocs, { recursive: true });
fs.mkdirSync(outArt, { recursive: true });

/** 一级页（与 docs/r5-route-list.md 对齐） */
const pages = [
  { slug: "workbench", path: "/" },
  { slug: "roasts", path: "/production/roasts" },
  { slug: "live", path: "/production/live" },
  { slug: "roasts-new", path: "/production/roasts/new" },
  { slug: "compare", path: "/production/compare" },
  { slug: "cupping", path: "/production/cupping" },
  { slug: "cupping-compare", path: "/production/cupping/compare" },
  { slug: "experiments", path: "/production/experiments" },
  { slug: "inventory", path: "/inventory" },
  { slug: "trace", path: "/commerce/trace" },
  { slug: "stocktakes", path: "/commerce/stocktakes" },
  { slug: "movements", path: "/inventory/movements" },
  { slug: "orders", path: "/commerce/orders" },
  { slug: "shipments", path: "/commerce/shipments" },
  { slug: "recipes", path: "/production/recipes" },
  { slug: "blends", path: "/production/blends" },
  { slug: "packaging", path: "/production/packaging" },
  { slug: "suggestions", path: "/production/suggestions" },
  { slug: "studio", path: "/settings/studio" },
  { slug: "members", path: "/settings/studio/members" },
  { slug: "sync", path: "/settings/sync" },
  { slug: "machines", path: "/production/machines" },
  { slug: "login", path: "/login" },
];

const widths = [
  { w: 1440, h: 900, tag: "1440" },
  { w: 390, h: 844, tag: "390" },
];

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome-stable",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

for (const vp of widths) {
  const page = await browser.newPage({
    viewport: { width: vp.w, height: vp.h },
  });
  for (const p of pages) {
    const name = `${p.slug}-${vp.tag}.png`;
    try {
      await page.goto(base + p.path, {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      await page.waitForTimeout(900);
      const buf = await page.screenshot({ fullPage: false, type: "png" });
      fs.writeFileSync(path.join(outDocs, name), buf);
      fs.writeFileSync(path.join(outArt, name), buf);
      console.log("ok", name);
    } catch (err) {
      console.error("fail", name, String(err));
    }
  }
  await page.close();
}

await browser.close();
console.log("done", pages.length * widths.length, "shots");
