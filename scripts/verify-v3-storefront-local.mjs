import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createGateway } from "../supabase/functions/mp-gateway/index.ts";

// This verifier requires the named local review PostgreSQL container and its
// loopback PostgREST bridge. It never uses application or hosted environment variables.
const database = process.env.AUTH_V3_TEST_PG_CONTAINER;
assert.ok(database?.startsWith("coffee-os-rc-"), "Use an isolated coffee-os-rc-* PostgreSQL container.");
const rest = new URL(process.env.AUTH_V3_POSTGREST_ORIGIN ?? "http://127.0.0.1:54338");
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(rest.hostname), "Use loopback PostgREST.");
const token = (name) => {
  const path = process.env[name];
  assert.ok(path, `Set ${name} to an isolated token file.`);
  return readFileSync(path, "utf8").trim();
};
const serviceJwt = token("AUTH_V3_TEST_SERVICE_JWT_FILE");
const anonJwt = token("AUTH_V3_ANON_JWT_FILE");
const runId = randomBytes(6).toString("hex");
const hash = (value) => createHash("sha256").update(value).digest("hex");
const fixture = (tag, bags) => ({
  tag, bags, owner: randomUUID(), studio: randomUUID(), store: `v3-review-${runId}-${tag}`,
  token: `mps_${randomBytes(24).toString("base64url")}`,
  refresh: `mpr_${randomBytes(24).toString("base64url")}`,
  trace: randomBytes(16).toString("base64url"),
});
const first = fixture("first", 2);
const second = fixture("second", 0);
const menu = `v3-menu-${runId}`;

function sql(statements) {
  return execFileSync("docker", ["exec", "-i", database, "psql", "-U", "postgres", "-X", "-v", "ON_ERROR_STOP=1", "-qAt"], {
    input: statements, encoding: "utf8",
  });
}

function insert({ tag, bags, owner, studio, store, token, refresh, trace }) {
  return `
    insert into auth.users(id,email,email_confirmed_at)
      values ('${owner}','${store}@example.test',clock_timestamp());
    insert into public.studios(id,name,created_by,data_owner_id)
      values ('${studio}','V3 storefront test ${tag}','${owner}','${owner}');
    insert into private.studio_access_grants(studio_id,source,plan)
      values ('${studio}','internal','business');
    insert into public.mp_storefronts(id,studio_id,owner_id,slug)
      values ('${store}','${studio}','${owner}','${store}');
    insert into public.products(id,studio_id,owner_id,code,name)
      values ('${store}-product','${studio}','${owner}','${store}','Private ${tag} name');
    insert into public.skus(id,product_id,studio_id,owner_id,code,name,net_weight_grams,unit_label)
      values ('${store}-sku','${store}-product','${studio}','${owner}','${store}','Internal SKU',227,'袋');
    insert into public.mp_catalog_skus
      (id,storefront_id,mp_sku_id,product_id,internal_sku_id,product_name_snapshot,sku_name_snapshot,net_weight_grams,unit_label,price_minor,enabled)
      values ('${store}-map','${store}','${menu}','${store}-product','${store}-sku','Review coffee','227 g',227,'袋',5800,true);
    insert into public.finished_lots(id,studio_id,owner_id,sku_id,lot_code,quality_status,on_hand_bags,released_bags)
      values ('${store}-lot','${studio}','${owner}','${store}-sku','V3-${tag}','released',${bags},${bags});
    insert into public.finished_lots(id,studio_id,owner_id,sku_id,lot_code,quality_status,on_hand_bags,released_bags,is_demo)
      values ('${store}-demo','${studio}','${owner}','${store}-sku','DEMO','released',100,100,true);
    insert into public.mp_trace_publications
      (code_hash,storefront_id,studio_id,owner_id,finished_lot_id,product_name,lot_code,events,published_by,published_at)
      values ('${hash(trace)}','${store}','${studio}','${owner}','${store}-lot','Review coffee','V3-${tag}',
        '[{"stage":"packed","title":"公开记录","internalCost":"hidden"}]','${owner}',clock_timestamp());
    insert into public.mp_customer_accounts (id,studio_id,owner_id,storefront_id,wx_openid)
      values ('${store}-consumer','${studio}','${owner}','${store}','${store}-customer');
    insert into public.mp_customer_sessions
      (token_hash,refresh_hash,account_id,studio_id,owner_id,storefront_id,expires_at,refresh_expires_at)
      values ('${hash(token)}','${hash(refresh)}','${store}-consumer','${studio}','${owner}','${store}',
        now() + interval '5 minutes',now() + interval '5 minutes');
  `;
}

function remove({ owner, studio, store }) {
  return `
    delete from public.mp_customer_sessions where storefront_id='${store}';
    delete from public.mp_customer_accounts where storefront_id='${store}';
    delete from public.mp_trace_publications where storefront_id='${store}';
    delete from public.finished_lots where studio_id='${studio}' and id in ('${store}-lot','${store}-demo');
    delete from public.mp_catalog_skus where storefront_id='${store}';
    delete from public.skus where id='${store}-sku';
    delete from public.products where id='${store}-product';
    delete from public.mp_storefronts where id='${store}';
    delete from public.studios where id='${studio}';
    delete from auth.users where id='${owner}';
  `;
}

const edgeEnv = {
  SUPABASE_URL: "https://loopback-test.invalid",
  SUPABASE_SECRET_KEYS: '{"default":"sb_secret_isolated_fixture_only"}',
  MP_WECHAT_STOREFRONT_ID: first.store,
  MP_PUBLIC_STOREFRONT_IDS: second.store,
};
let upstreamRequests = 0;
const edge = createGateway((name) => edgeEnv[name], async (input, init) => {
  const url = new URL(input);
  assert.equal(url.origin, edgeEnv.SUPABASE_URL);
  assert.ok(url.pathname.startsWith("/rest/v1/"));
  const headers = new Headers(init?.headers);
  headers.delete("apikey");
  headers.set("Authorization", `Bearer ${serviceJwt}`);
  upstreamRequests += 1;
  return fetch(rest.origin + url.pathname.slice("/rest/v1".length) + url.search, { ...init, headers });
});

async function app(path, { token, method = "GET", body } = {}) {
  const response = await edge(new Request("https://review-fixture.invalid/mp-gateway" + path, {
    method, headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }));
  return { status: response.status, json: await response.json() };
}

try {
  sql(`begin;
    insert into public.mp_official_menu_skus
      (mp_sku_id,mp_product_id,product_name,sku_name,net_weight_grams,unit_label,price_minor,active)
      values ('${menu}','${menu}','Review coffee','227 g',227,'袋',5800,true);
    ${insert(first)}
    ${insert(second)}
    commit;`);

  const checkCatalog = async (shop, stock) => {
    const result = await app(`/catalog/products/${menu}?storefront=${shop}`);
    assert.equal(result.status, 200);
    assert.equal(result.json.value.product.availability, stock);
    assert.ok(!JSON.stringify(result.json).includes("Private"));
  };
  await checkCatalog(first.store, "in_stock");
  await checkCatalog(second.store, "out_of_stock");
  console.log("PASS real PostgREST catalog scopes one SKU and different stock to two storefronts");

  const trace = await app(`/trace/${first.trace}?storefront=${first.store}`);
  assert.equal(trace.status, 200);
  assert.deepEqual(trace.json.value, {
    productName: "Review coffee", lotCode: "V3-first", events: [{ stage: "packed", title: "公开记录" }],
  });
  assert.equal((await app(`/trace/${first.trace}?storefront=${second.store}`)).status, 404);
  const outside = await fetch(rest.origin + "/rpc/mp_read_public_trace", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${anonJwt}` },
    body: JSON.stringify({ p_code_hash: hash(first.trace), p_storefront_id: first.store }),
  });
  assert.ok([401, 403].includes(outside.status));
  console.log("PASS real PostgreSQL binds the published snapshot to its shop and denies direct anon RPC");

  const identity = await app(`/me?storefront=${first.store}`, { token: first.token });
  assert.equal(identity.status, 200);
  assert.equal(identity.json.value.account.id, first.store + "-consumer");
  assert.equal((await app(`/orders?storefront=${second.store}`, { token: first.token })).status, 401);
  assert.equal((await app(`/auth/refresh?storefront=${second.store}`, {
    method: "POST", body: { refreshToken: first.refresh },
  })).status, 401);
  assert.equal((await app(`/me?storefront=${first.store}`, { token: first.token })).status, 200);
  console.log("PASS real PostgREST denies cross-shop order and refresh without invalidating the original session");

  const count = upstreamRequests;
  assert.equal((await app(`/catalog/products?storefront=${second.store}&storefront=${first.store}`)).status, 404);
  assert.equal(upstreamRequests, count);
  console.log("PASS duplicate storefront guards stop before querying the database");
} finally {
  sql(`begin;
    ${remove(first)}
    ${remove(second)}
    delete from public.mp_official_menu_skus where mp_sku_id='${menu}';
    commit;`);
}
