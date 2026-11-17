import { chromium } from "playwright-core";
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const sqlitePath = process.env.SQLITE_PATH ?? "/tmp/ui-accept.sqlite";
const base = process.env.ACCEPT_BASE ?? "http://127.0.0.1:3847";
const out = path.join(process.cwd(), "artifacts/screenshots/accept");
fs.mkdirSync(out, { recursive: true });

const cases = [];
function record(name, ok, detail) {
  cases.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name} ${detail ?? ""}`);
}

function balances() {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  const rows = db
    .prepare(
      `SELECT p.name AS name, b.on_hand_grams AS on_hand, b.released_qty AS released
       FROM inventory_balances b
       JOIN green_bean_lots l ON l.id = b.green_bean_lot_id
       JOIN green_bean_profiles p ON p.id = l.profile_id
       ORDER BY p.name`,
    )
    .all();
  db.close();
  return Object.fromEntries(rows.map((row) => [row.name, row]));
}

function batchCount() {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  const row = db.prepare(`SELECT COUNT(*) AS c FROM roast_batches`).get();
  db.close();
  return Number(row.c);
}

function roastedCount() {
  const db = new DatabaseSync(sqlitePath, { readOnly: true });
  const row = db.prepare(`SELECT COUNT(*) AS c FROM roasted_lots`).get();
  db.close();
  return Number(row.c);
}

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome-stable",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

async function shot(name) {
  await page.screenshot({ path: path.join(out, name) });
}

try {
  const before = balances();
  record(
    "seed",
    before["甲豆"]?.on_hand > 0 && before["乙豆"]?.on_hand > 0,
    JSON.stringify(before),
  );

  await page.goto(`${base}/production/roasts/new`, { waitUntil: "domcontentloaded" });
  const create = page.getByRole("button", { name: "创建台账草稿" });
  await create.waitFor();
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll("button")].find((item) =>
      item.textContent?.includes("创建台账草稿"),
    );
    return button && !button.disabled;
  });
  await page.locator("select").nth(0).selectOption({ label: "甲豆 · LOT-A" });
  await page.getByLabel("计划（kg）").first().fill("1");
  await page.getByRole("button", { name: "再加一行生豆" }).click();
  await page.locator("select").nth(2).selectOption({ label: "乙豆 · LOT-B" });
  await page.getByLabel("计划（kg）").nth(1).fill("2");
  await page.getByText("多行领料已停用").waitFor();
  const issueBtn = page.getByRole("button", { name: "创建并确认领料" });
  record("dual-ui-issue-disabled", await issueBtn.isDisabled(), "button");
  await create.click();
  await page.waitForURL(/\/production\/roasts\/(?!new)/);
  const afterDraft = balances();
  record(
    "dual-draft-stock-unchanged",
    afterDraft["甲豆"].on_hand === before["甲豆"].on_hand &&
      afterDraft["乙豆"].on_hand === before["乙豆"].on_hand,
    JSON.stringify(afterDraft),
  );
  await page.getByText("不能确认领料").waitFor();
  await shot("dual-draft-1440.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("dual-draft-390.png");
  await page.setViewportSize({ width: 1440, height: 900 });
  const batchUrl = page.url();
  const batchId = batchUrl.split("/").pop();
  const refused = await page.request.post(`${base}/api/roast-batches/${batchId}/issue`, {
    data: { idempotencyKey: `accept-multi-${batchId}` },
  });
  const refusedBody = await refused.json();
  const afterRefuse = balances();
  record(
    "dual-api-issue-refused",
    refused.status() === 409 &&
      afterRefuse["甲豆"].on_hand === before["甲豆"].on_hand &&
      afterRefuse["乙豆"].on_hand === before["乙豆"].on_hand,
    `${refused.status()} ${refusedBody.error?.message ?? ""}`,
  );

  await page.goto(`${base}/production/roasts/new`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll("button")].find((item) =>
      item.textContent?.includes("创建台账草稿"),
    );
    return button && !button.disabled;
  });
  await page.locator("select").nth(0).selectOption({ label: "甲豆 · LOT-A" });
  await page.getByLabel("计划（kg）").first().fill("1");
  const beforeSingle = balances();
  await page.getByRole("checkbox", { name: /我了解/ }).check();
  await page.getByRole("button", { name: "领料并开始" }).click();
  await page.waitForURL(/\/production\/roasts\/(?!new)/);
  const afterIssue = balances();
  record(
    "single-issue-lot-a",
    afterIssue["甲豆"].on_hand === beforeSingle["甲豆"].on_hand - 1000 &&
      afterIssue["乙豆"].on_hand === beforeSingle["乙豆"].on_hand,
    JSON.stringify(afterIssue),
  );
  await page.getByText("没有可靠曲线", { exact: true }).waitFor();
  await shot("no-curve-1440.png");
  for (const label of ["入豆", "转黄", "一爆开始", "下豆"]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    await page.getByRole("button", { name: `${label}已记` }).waitFor();
  }
  await page.getByRole("button", { name: "结束烘焙" }).click();
  await page.getByText("待补全").first().waitFor();
  record("finish-without-weight", (await page.locator("body").innerText()).includes("待补全"), "awaiting");
  await page.locator("input[inputmode=decimal]").nth(0).fill("1");
  await page.locator("input[inputmode=decimal]").nth(1).fill("0.86");
  await page.getByRole("button", { name: "保存重量" }).click();
  await page.getByText("0.86 kg").first().waitFor();
  const roastedBefore = roastedCount();
  await page.getByRole("button", { name: "结束烘焙" }).click();
  await page.getByText("已完成").first().waitFor();
  await page.getByText("熟豆批次").waitFor();
  record(
    "finish-with-weight",
    roastedCount() === roastedBefore + 1,
    `roasted=${roastedCount()}`,
  );
  await shot("completed-no-curve-1440.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("completed-no-curve-390.png");
  await page.setViewportSize({ width: 1440, height: 900 });

  const curveId = page.url().split("/").pop();
  const curveText = fs.readFileSync(
    path.join(process.cwd(), "fixtures/curves/artisan-ethiopia-sidama-demo.tsv"),
    "utf8",
  );
  const imported = await page.request.post(`${base}/api/roast-batches/${curveId}/curve/import`, {
    data: {
      filename: "artisan-ethiopia-sidama-demo.tsv",
      text: curveText,
      isDemo: true,
      format: "artisan",
    },
  });
  record("curve-import", imported.status() === 201, String(imported.status()));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByText("演示数据").waitFor();
  await page.getByText("发展时间比例").waitFor();
  const curveBody = await page.locator("body").innerText();
  record(
    "curve-visible",
    curveBody.includes("°C") && !curveBody.includes("没有可靠曲线"),
    "replay",
  );
  await shot("with-curve-1440.png");
  await page.setViewportSize({ width: 390, height: 844 });
  await shot("with-curve-390.png");
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto(`${base}/production/roasts/new`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll("button")].find((item) =>
      item.textContent?.includes("创建台账草稿"),
    );
    return button && !button.disabled;
  });
  await page.getByLabel("计划（kg）").first().fill("0.3");
  await page.getByRole("button", { name: "保存到本机" }).click();
  await page.getByText("已存到本机").waitFor();
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "创建台账草稿" }).click();
  await page.getByText("网络中断").waitFor();
  const storedOffline = await page.evaluate(() => localStorage.getItem("sx_roast_quick_draft_v1"));
  record("offline-keeps-draft", Boolean(storedOffline && storedOffline.includes("300")), storedOffline?.slice(0, 180) ?? "");
  await shot("offline-1440.png");
  await page.context().setOffline(false);
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "恢复本机暂存" }).click();
  await page.getByLabel("计划（kg）").first().waitFor();
  const restored = await page.getByLabel("计划（kg）").first().inputValue();
  record("restore-after-reload", restored === "0.3", restored);

  await page.waitForFunction(() => {
    const button = [...document.querySelectorAll("button")].find((item) =>
      item.textContent?.includes("创建台账草稿"),
    );
    return button && !button.disabled;
  });
  const countBeforeDrop = batchCount();
  await page.route("**/api/roast-batches", async (route) => {
    if (route.request().method() !== "POST") {
      await route.continue();
      return;
    }
    await route.fetch();
    await route.abort();
  });
  await page.getByRole("button", { name: "创建台账草稿" }).click();
  await page.getByText("已接上").waitFor({ timeout: 15000 });
  await page.unroute("**/api/roast-batches");
  const countAfterDrop = batchCount();
  record(
    "dropped-response-one-batch",
    countAfterDrop === countBeforeDrop + 1,
    `${countBeforeDrop} -> ${countAfterDrop}`,
  );
  await page.getByRole("button", { name: "创建台账草稿" }).click();
  await page.waitForURL(/\/production\/roasts\/(?!new)/);
  record(
    "retry-adopts-existing",
    batchCount() === countAfterDrop,
    `count=${batchCount()}`,
  );

  const viewer = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await viewer.route("**/api/studio/members", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        ok: true,
        value: { studio: { role: "viewer", name: "只读验收" }, mode: "local" },
      }),
    });
  });
  await viewer.goto(`${base}/production/roasts/new`, { waitUntil: "domcontentloaded" });
  await viewer.getByTestId("roast-quick").getByText("只读", { exact: true }).waitFor();
  const viewerCreate = viewer.getByRole("button", { name: "创建台账草稿" });
  record("viewer-button-disabled", await viewerCreate.isDisabled(), "create");
  await viewer.screenshot({ path: path.join(out, "viewer-1440.png") });
  const apiAsViewer = await viewer.request.post(`${base}/api/roast-batches/missing-batch/issue`, {
    data: { idempotencyKey: "viewer-probe" },
  });
  record(
    "viewer-api-not-forbidden",
    apiAsViewer.status() === 404,
    `status=${apiAsViewer.status()}（本地接口不返回 403）`,
  );
  await viewer.close();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/production/roasts/new`, { waitUntil: "domcontentloaded" });
  await shot("new-390.png");
} catch (error) {
  record("script-exception", false, String(error));
  try {
    await shot("failure.png");
  } catch {
    // ignore
  }
}

fs.writeFileSync(path.join(out, "cases.json"), JSON.stringify(cases, null, 2));
await browser.close();
const failed = cases.filter((item) => !item.ok);
if (failed.length) {
  console.error(JSON.stringify(failed, null, 2));
  process.exit(1);
}
