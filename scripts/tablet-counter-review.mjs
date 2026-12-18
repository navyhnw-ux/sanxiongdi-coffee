import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const fixturePath = process.env.TABLET_FIXTURE;
if (!fixturePath) throw new Error("TABLET_FIXTURE must point to the seed script JSON output.");
const fixture = JSON.parse(await readFile(fixturePath, "utf8"));
const base = new URL(process.env.TABLET_REVIEW_BASE ?? "http://127.0.0.1:3847");
assert(["localhost", "127.0.0.1"].includes(base.hostname), "The fixture only runs against a local server.");
const destination = process.env.TABLET_REVIEW_OUTPUT ?? "artifacts/screenshots/tablet-counter-review";
await mkdir(destination, { recursive: true });

const studioA = "00000000-0000-4000-8000-000000000001";
const studioB = "00000000-0000-4000-8000-000000000002";
const sku = "rock_blend_1_227";
let studioId = studioA;
let role = "viewer";
let counter = true;
let order = null;
let confirmations = 0;
let reserved = false;
let completed = false;
let reserveCommitted = 0;
let shipmentCommitted = 0;
const drafts = [];
const reserves = [];
const shipments = [];
const unexpectedWrites = [];

const browser = await chromium.launch({
  executablePath: process.env.TABLET_REVIEW_CHROMIUM ?? "/usr/bin/chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
try {
  const context = await browser.newContext({ viewport: { width: 1194, height: 834 }, serviceWorkers: "block" });
  const page = await context.newPage();
  await context.route("**/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    const send = (value) => route.fulfill({ json: { ok: true, value } });

    if (path === "/api/studio/memberships") {
      return send({ mode: "cloud", memberships: [{ studioId, name: "合成验收工作室", role }] });
    }
    if (path === "/api/studio/sync") return send({ userEmail: "review@example.test" });
    if (path === "/api/studio/active") return send({ studioId, role });
    if (path === "/api/studio/membership") {
      return send({ studioId, capabilities: { coreWrite: true, counter } });
    }
    if (path === "/api/roast-batches") return send([]);
    if (path === "/api/studio/mp-catalog/mappings") {
      assert.equal(request.headers()["x-expected-studio-id"], studioId);
      return send({ items: [{
        mpSkuId: sku, mapped: true, internalProductId: fixture.productId, internalSkuId: fixture.skuId,
      }] });
    }
    if (path === "/api/orders" && method === "GET") {
      assert.equal(request.headers()["x-expected-studio-id"], studioA);
      return send([]); // simulate an order list that has not caught up with the committed draft
    }
    if (path === "/api/tablet/counter/orders") {
      assert.equal(request.headers()["x-expected-studio-id"], studioA);
      drafts.push({ body: request.postData(), key: request.headers()["idempotency-key"] });
      order ??= { id: "order-fixture" };
      return drafts.length === 1 ? route.abort("connectionreset") : send({ order });
    }
    if (path === "/api/orders/order-fixture") {
      assert.equal(request.headers()["x-expected-studio-id"], studioA);
      return send({
        order: { status: completed ? "completed" : confirmations ? "confirmed" : "draft" },
        items: [{ id: "line-fixture", reservedBags: reserved ? 1 : 0, shippedBags: completed ? 1 : 0 }],
      });
    }
    if (path === "/api/tablet/counter/orders/order-fixture/confirm") {
      assert.equal(request.headers()["x-expected-studio-id"], studioA);
      confirmations += 1;
      return send({ status: "confirmed" });
    }
    if (path === "/api/tablet/counter/orders/order-fixture/reserve") {
      assert.equal(request.headers()["x-expected-studio-id"], studioA);
      const body = request.postDataJSON();
      assert.equal(body.finishedLotId, fixture.finishedLotId);
      reserves.push(body);
      if (!reserved) {
        reserved = true;
        reserveCommitted += 1;
        return route.abort("connectionreset");
      }
      return send({ reservationId: "reservation-fixture" });
    }
    if (path === "/api/tablet/counter/shipments") {
      assert.equal(request.headers()["x-expected-studio-id"], studioA);
      const shipment = request.postDataJSON();
      assert.equal(shipment.lines[0].reservationId, "reservation-fixture");
      shipments.push(shipment);
      if (!completed) {
        completed = true;
        shipmentCommitted += 1;
        return route.abort("connectionreset");
      }
      return send({ shipmentId: "shipment-fixture" });
    }
    if (method !== "GET") unexpectedWrites.push(`${method} ${path}`);
    return route.fulfill({ status: 404, json: { ok: false } });
  });

  const url = new URL(`/tablet/counter?sku=${sku}`, base);
  const settle = page.getByRole("button", { name: "结算并出库" });
  const resume = page.getByRole("button", { name: "继续这一单" });
  const fillWeight = async () => {
    const weight = page.getByLabel("单袋重量（克）");
    await weight.fill("");
    await weight.fill("227");
  };

  await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 120000 });
  await fillWeight();
  await page.getByText("当前角色不能结算", { exact: false }).waitFor();
  assert.equal(await settle.isDisabled(), true);

  role = "roaster";
  counter = false;
  await page.reload();
  await fillWeight();
  await page.getByText("当前工作室暂未开通门店结算", { exact: false }).waitFor();
  assert.equal(await settle.isDisabled(), true);

  counter = true;
  await page.reload();
  await page.getByRole("button", { name: "填入标称净含量（模拟）" }).click();
  assert.equal(await settle.isDisabled(), true);
  await fillWeight();
  await page.getByText("重量来源：手动录入", { exact: false }).waitFor();
  await page.getByRole("button", { name: "店员", exact: true }).click();
  assert.equal(await settle.isEnabled(), true);
  await page.screenshot({ path: `${destination}/01-counter-landscape.png`, fullPage: true });

  await settle.click();
  await page.getByText("网络断开，结算结果未确认", { exact: false }).waitFor();
  await page.screenshot({ path: `${destination}/02-create-response-lost.png`, fullPage: true });
  await page.getByRole("button", { name: "查询这一单是否已建立" }).click();
  await page.getByRole("button", { name: "用原请求重试建单" }).click();
  await page.getByText("订单已建立，履约结果待核对", { exact: false }).waitFor();

  studioId = studioB;
  await page.reload();
  await fillWeight();
  assert.equal(await resume.count(), 0);

  studioId = studioA;
  await page.reload();
  await resume.click();
  await page.getByText("履约结果待核对，请继续这一单。", { exact: true }).waitFor();
  await resume.click();
  await page.getByText("出库已记录", { exact: true }).waitFor();
  await page.screenshot({ path: `${destination}/03-shipment-reconciled.png`, fullPage: true });

  assert.equal(drafts.length, 2);
  assert.deepEqual(drafts[0], drafts[1]);
  assert.equal(confirmations, 1);
  assert.equal(reserves.length, 2);
  assert.equal(reserves[0].idempotencyKey, reserves[1].idempotencyKey);
  assert.deepEqual(reserves[1], { ...reserves[0], replayOnly: true });
  assert.equal(shipments.length, 1);
  assert.equal(reserveCommitted, 1);
  assert.equal(shipmentCommitted, 1);
  assert.deepEqual(unexpectedWrites, []);
  console.log("PASS role and entitlement denials; original draft body/key replay; workspace switch isolation; original reservation recovery; shipment response reconciliation");
} finally {
  await browser.close();
}
