import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const out = path.join(process.cwd(), "artifacts/screenshots");
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: "/usr/bin/google-chrome-stable",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});

const report = { clicks: [], failures: [], heights: [] };

function noteClick(flow, label) {
  report.clicks.push({ flow, label, n: report.clicks.filter((c) => c.flow === flow).length + 1 });
}

async function shot(page, name) {
  await page.screenshot({
    path: path.join(out, name),
    fullPage: false,
  });
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  if (overflow.scrollWidth > overflow.clientWidth + 2) {
    report.failures.push(`${name} horizontal overflow ${overflow.scrollWidth}>${overflow.clientWidth}`);
  }
}

async function click(page, locator, flow, label) {
  await locator.click();
  noteClick(flow, label);
}

const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const consoleErrors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") consoleErrors.push(msg.text());
});
page.on("pageerror", (err) => consoleErrors.push(String(err)));

await page.goto("http://127.0.0.1:3847/", { waitUntil: "networkidle" });
const homeText = await page.locator("[data-testid=workbench]").innerText();
if (homeText.includes("较昨日") || homeText.includes("186")) {
  report.failures.push("home still shows demo metrics");
}
if (!homeText.includes("离线台账") && !homeText.includes("未连接云端")) {
  report.failures.push("home missing offline notice");
}
await shot(page, "home-1440.png");

await click(page, page.getByRole("link", { name: /进行中/ }).first(), "home-to-roasting", "进行中");
await page.waitForURL(/status=roasting/);
await shot(page, "roasts-roasting-1440.png");

await click(page, page.getByRole("link", { name: /RB-/ }).first(), "home-to-roasting", "打开批次");
await page.waitForURL(/\/production\/roasts\/.+/);
const workspace = await page.locator("body").innerText();
if (!workspace.includes("演示数据")) {
  report.failures.push("imported demo curve missing badge");
}
if (!workspace.includes("失重率")) {
  report.failures.push("workspace missing loss label");
}
if (await page.getByRole("button", { name: "转黄已记" }).count() !== 1) {
  report.failures.push("yellow shortcut was not locked");
}
await shot(page, "workspace-1440.png");

if ((await page.getByRole("button", { name: "入豆已记" }).count()) === 0) {
  await click(page, page.getByRole("button", { name: "入豆", exact: true }), "record-charge", "入豆");
  await page.getByRole("button", { name: "入豆已记" }).waitFor();
} else {
  noteClick("record-charge", "入豆已锁定，未再提交");
}

await page.goto("http://127.0.0.1:3847/production/roasts", { waitUntil: "networkidle" });
await page.getByLabel("关键字").fill("夹具");
noteClick("filter", "输入关键字");
await page.getByRole("checkbox", { name: /选择/ }).nth(0).check();
noteClick("compare", "选择第1条");
await page.getByRole("checkbox", { name: /选择/ }).nth(1).check();
noteClick("compare", "选择第2条");
await click(page, page.getByRole("link", { name: "比较所选曲线" }), "compare", "比较所选曲线");
await page.waitForURL(/\/production\/compare\?ids=/);
await shot(page, "compare-1440.png");

await page.goto("http://127.0.0.1:3847/production/roasts/new", { waitUntil: "networkidle" });
await shot(page, "new-1440.png");
const kg = page.getByLabel("计划（kg）").first();
await kg.fill("80");
noteClick("refuse-stock", "填写超额");
const refused = await page.locator("body").innerText();
if (!refused.includes("库存不足")) report.failures.push("over-plan did not refuse");
const create = page.getByRole("button", { name: "创建台账草稿" });
if (await create.isEnabled()) report.failures.push("create stayed enabled when stock is short");

await kg.fill("0.2");
noteClick("draft", "改回小计划");
const requests = [];
page.on("request", (req) => {
  if (req.method() === "POST") requests.push(req.url());
});
await click(page, page.getByRole("button", { name: "保存到本机" }), "draft", "保存到本机");
const stored = await page.evaluate(() => localStorage.getItem("sx_roast_quick_draft_v1"));
if (!stored || stored.includes("issuedGrams")) {
  report.failures.push("local draft missing or smuggled inventory");
}
if (requests.some((url) => url.includes("/api/roast-batches"))) {
  report.failures.push("local save called roast API");
}
await click(page, create, "draft", "创建台账草稿");
await page.waitForURL(/\/production\/roasts\/(?!new)/);
const detail = await page.locator("body").innerText();
if (!detail.includes("草稿")) report.failures.push("created batch is not draft");
if (requests.filter((url) => url.endsWith("/issue")).length) {
  report.failures.push("draft create also issued stock");
}

await page.goto("http://127.0.0.1:3847/production/roasts", { waitUntil: "networkidle" });
await click(page, page.getByRole("link", { name: "复制最近一批计划" }), "copy", "复制最近一批计划");
await page.waitForURL(/copy=/);
const copyText = await page.locator("body").innerText();
if (!copyText.includes("未复制出豆量")) report.failures.push("copy note missing");
if (copyText.includes("4.30")) report.failures.push("copy form shows historical drop weight");
await shot(page, "copy-1440.png");

const quick = page.getByRole("link", { name: "新建烘焙" }).first();
const box = await quick.boundingBox();
report.heights.push({ name: "新建烘焙-1440", height: box?.height ?? 0 });

await page.setViewportSize({ width: 390, height: 844 });
await page.goto("http://127.0.0.1:3847/", { waitUntil: "networkidle" });
await shot(page, "home-390.png");
const mobileQuick = page.getByRole("link", { name: "新建烘焙" }).first();
const mobileBox = await mobileQuick.boundingBox();
report.heights.push({ name: "新建烘焙-390", height: mobileBox?.height ?? 0 });
if ((mobileBox?.height ?? 0) < 44) report.failures.push("mobile quick action under 44px");
await click(page, mobileQuick, "mobile-new", "新建烘焙");
await page.waitForURL(/\/production\/roasts\/new/);
await shot(page, "new-390.png");
await page.goto("http://127.0.0.1:3847/production/roasts", { waitUntil: "networkidle" });
await shot(page, "roasts-390.png");
await page.goto("http://127.0.0.1:3847/production/roasts?status=roasting", {
  waitUntil: "networkidle",
});
await page.getByRole("link", { name: /RB-/ }).first().click();
noteClick("mobile-workspace", "打开批次");
await shot(page, "workspace-390.png");

const empty = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await empty.goto("http://127.0.0.1:3848/", { waitUntil: "networkidle" });
const emptyText = await empty.locator("[data-testid=workbench]").innerText();
if (!emptyText.includes("今天没有待办")) report.failures.push("empty home missing empty state");
if (emptyText.includes("186") || emptyText.includes("较昨日")) {
  report.failures.push("empty home has demo numbers");
}
await empty.screenshot({ path: path.join(out, "home-empty-1440.png") });
await empty.goto("http://127.0.0.1:3848/production/roasts", { waitUntil: "networkidle" });
await empty.screenshot({ path: path.join(out, "roasts-empty-1440.png") });
await empty.setViewportSize({ width: 390, height: 844 });
await empty.goto("http://127.0.0.1:3848/", { waitUntil: "networkidle" });
await empty.screenshot({ path: path.join(out, "home-empty-390.png") });

report.consoleErrors = consoleErrors.filter((line) => !line.includes("favicon"));
fs.writeFileSync(path.join(out, "interaction-report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
await browser.close();
if (report.failures.length || report.consoleErrors.length) process.exit(1);
