import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const base = process.env.ACCEPT_BASE ?? "http://127.0.0.1:3847";
const out = process.env.ACCEPT_OUTPUT_DIR ?? path.join(process.cwd(), "artifacts/screenshots/overflow");
fs.mkdirSync(out, { recursive: true });

const actions = ["新建烘焙", "采购入库", "新建杯测", "销售出库"];
const results = [];

function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail ?? ""}`);
}

const browser = await chromium.launch({
  executablePath: process.env.ACCEPT_CHROME,
  headless: true,
});

async function metrics(page) {
  return page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
}

async function assertNoPageOverflow(page, label) {
  const box = await metrics(page);
  record(
    `${label}-scroll`,
    box.scrollWidth <= box.innerWidth,
    `scrollWidth=${box.scrollWidth} innerWidth=${box.innerWidth}`,
  );
}

async function assertClickable(page, name) {
  const link = page.getByTestId("workbench").getByRole("link", { name, exact: true });
  await link.scrollIntoViewIfNeeded();
  const box = await link.boundingBox();
  if (!box || box.width < 8 || box.height < 44) {
    record(`${name}-box`, false, JSON.stringify(box));
    return;
  }
  const hit = await page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return el ? el.closest("a")?.textContent?.replace(/\s+/g, "") ?? "" : "";
  }, { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 20) });
  record(`${name}-hit`, hit.includes(name.replace(/\s/g, "")), `hit=${hit} h=${Math.round(box.height)}`);
}

try {
  for (const viewport of [
    { width: 390, height: 844, tag: "390" },
    { width: 1440, height: 900, tag: "1440" },
  ]) {
    const page = await browser.newPage({ viewport });
    await page.goto(`${base}/`, { waitUntil: "domcontentloaded" });
    await page.getByTestId("workbench").waitFor();
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await assertNoPageOverflow(page, `home-${viewport.tag}`);
    await page.screenshot({ animations: "disabled", path: path.join(out, `home-${viewport.tag}.png`) });
    for (const name of actions) {
      await assertClickable(page, name);
    }
    await page.evaluate(() => {
      const nodes = document.querySelectorAll("[data-testid=workbench] .truncate");
      nodes.forEach((node, index) => {
        node.textContent =
          index % 2 === 0
            ? "RB-261117-003待补全缺少实际投豆重量下豆重量入豆Charge事件下豆Drop事件"
            : "缺少：实际投豆重量、下豆重量、入豆（Charge）事件、下豆（Drop）事件，以及没有空格的超长说明ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
      });
      const value = document.querySelector("[data-testid=workbench] dd");
      if (value) value.textContent = "12345678901234567890.00 kg";
    });
    await assertNoPageOverflow(page, `home-long-${viewport.tag}`);
    await page.close();
  }

  fs.writeFileSync(path.join(out, "overflow-check.json"), JSON.stringify(results, null, 2));
} finally {
  await browser.close();
}
if (results.some((item) => !item.ok)) process.exit(1);
