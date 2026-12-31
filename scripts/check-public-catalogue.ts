// npx --no-install vite-node scripts/check-public-catalogue.ts
// Set CHECK_PUBLIC_CATALOGUE=1 to read both public channels. No credentials or writes.
import assert from "node:assert/strict";
import { MENU_PRODUCTS, type MenuSku } from "../src/domain/mp/menu-catalog.ts";
import { formatCnyMinor } from "../src/domain/mp/money.ts";

const web = "https://tbcoffeeos.com/api/retail?";
const os = "https://app.tbcoffeeos.com/api/mp/v1/catalog/products";
type Reply = { status: number; data: unknown };

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

async function read(url: string): Promise<Reply> {
  try {
    const response = await fetch(url, {
      method: "GET", credentials: "omit", redirect: "error", cache: "no-store",
      signal: AbortSignal.timeout(9000),
    });
    return { status: response.status, data: await response.json().catch(() => null) };
  } catch {
    return { status: 0, data: null };
  }
}

function sourceState(reply: Reply, id: string, sku: MenuSku) {
  const body = object(reply.data);
  const error = object(body.error);
  if (reply.status === 503 && error.code === "CLOUD_STORAGE_REQUIRED") return "cloud_blocked";
  if (reply.status === 404 && body.ok === false && error.code === "NOT_FOUND" &&
      error.message === "商品未上架") return "unlisted";
  if (reply.status !== 200 || body.ok !== true) return "unavailable";
  const product = object(object(body.value).product);
  if (product.productId !== id || !Array.isArray(product.skus) || !product.skus.length)
    return "invalid_product";
  const matches = product.skus.map(object).filter(s => s.skuId === sku.skuId);
  if (!matches.length) return "unlisted";
  const s = matches[0];
  if (matches.length !== 1 || s.priceKind !== "official" ||
      s.priceText !== formatCnyMinor(sku.priceMinor) ||
      s.netWeightGrams !== sku.netWeightGrams || s.unitLabel !== sku.unitLabel)
    return "contract_mismatch";
  return availability(s.availability);
}

function availability(value: unknown) {
  return value === "in_stock" || value === "out_of_stock" ? value : "unknown";
}

function webState(reply: Reply, sku: MenuSku) {
  const body = object(reply.data);
  if (reply.status !== 200) return "unavailable";
  if (body.catalogStatus === "unlisted") return "unlisted";
  if (body.catalogStatus !== "available") return "unavailable";
  const state = object(body.skuState)[sku.skuId];
  return state === "unlisted" ? state : availability(state);
}

function sameMenu(ids: unknown[]) {
  return ids.length === MENU_PRODUCTS.length &&
    MENU_PRODUCTS.every(p => ids.includes(p.productId));
}

function listed(osList: Reply, webList: Reply) {
  const data = object(osList.data);
  const value = object(data.value);
  const site = object(webList.data);
  return osList.status === 200 && data.ok === true && value.nextCursor === null &&
    value.menuLabel === "售价清单" && Array.isArray(value.items) &&
    sameMenu(value.items.map(item => object(item).productId)) &&
    webList.status === 200 && site.catalogStatus === "available" &&
    Array.isArray(site.listed) && sameMenu(site.listed);
}

async function check() {
  const [osList, webList] = await Promise.all([read(os + "?limit=50"), read(web + "view=listing")]);
  const listOK = listed(osList, webList);
  console.log({ listOK, osHTTP: osList.status, webHTTP: webList.status });
  const rows = [];
  for (const product of MENU_PRODUCTS) {
    const id = encodeURIComponent(product.productId);
    const [source, site] = await Promise.all([read(os + "/" + id), read(web + "id=" + id + "&view=stock")]);
    for (const sku of product.skus) {
      const upstream = sourceState(source, product.productId, sku);
      const website = webState(site, sku);
      rows.push({ sku: sku.skuId, osHTTP: source.status, webHTTP: site.status, upstream, website,
        verified: upstream === website && (upstream === "in_stock" || upstream === "out_of_stock") });
    }
  }
  console.table(rows);
  // A genuinely sold-out SKU can be synchronized. This does not test payment or checkout.
  if (!listOK || !rows.every(row => row.verified)) process.exitCode = 1;
}

function selfTest() {
  const { productId, skus } = MENU_PRODUCTS[0];
  const sku = skus[0];
  const row = { ...sku, priceKind: "official", priceText: formatCnyMinor(sku.priceMinor), availability: "out_of_stock" };
  const project = (...items: unknown[]) => sourceState({ status: 200,
    data: { ok: true, value: { product: { productId, skus: items } } } }, productId, sku);
  assert.equal(project(row), "out_of_stock");
  assert.equal(project(row, row), "contract_mismatch");
  assert.equal(project({ ...row, priceText: "¥0.01" }), "contract_mismatch");
  assert.equal(project({ ...row, netWeightGrams: 1 }), "contract_mismatch");
  assert.equal(project({ ...row, skuId: skus[1].skuId }), "unlisted");
  assert.equal(sourceState({ status: 503, data: { error: { code: "CLOUD_STORAGE_REQUIRED" } } }, productId, sku), "cloud_blocked");
  const skuState = { [sku.skuId]: "in_stock" };
  assert.equal(webState({ status: 200, data: { catalogStatus: "unavailable", skuState } }, sku), "unavailable");
  assert.equal(webState({ status: 200, data: { catalogStatus: "available", skuState } }, sku), "in_stock");
  assert.equal(webState({ status: 200, data: { catalogStatus: "available" } }, sku), "unknown");
  const ids = MENU_PRODUCTS.map(p => p.productId);
  assert.equal(sameMenu(ids), true);
  assert.equal(sameMenu([...ids.slice(1), ids[1]]), false);
  console.log("Public catalogue self-test passed.");
}

assert.equal(MENU_PRODUCTS.length, 7);
const skuIds = MENU_PRODUCTS.flatMap(p => p.skus.map(s => s.skuId));
assert.equal(skuIds.length, 19);
assert.equal(new Set(skuIds).size, 19);
selfTest();
if (process.env.CHECK_PUBLIC_CATALOGUE === "1") await check();
