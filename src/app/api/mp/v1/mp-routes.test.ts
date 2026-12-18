import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getMembers } from "@/app/api/studio/members/route";
import { findForbiddenJsonTokens, findForbiddenKeys } from "@/domain/mp/whitelist";
import { getRetailLedger, resetRetailLedgerForTests } from "@/services/mp/retail-ledger";
import { resetMpGatewayForTests } from "@/services/mp/singleton";
import { POST as previewLogin } from "./auth/preview-login/route";
import { POST as createOrder, GET as listOrders } from "./orders/route";
import { GET as getOrder } from "./orders/[id]/route";
import { POST as createAddress } from "./addresses/route";
import { GET as catalog } from "./catalog/products/route";
import { GET as product } from "./catalog/products/[productId]/route";

function jsonRequest(url: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("mp routes", () => {
  beforeEach(() => {
    resetMpGatewayForTests();
    resetRetailLedgerForTests();
  });

  it("fails closed for a hosted catalogue without the storefront gateway", async () => {
    vi.stubEnv("MP_ALLOW_EPHEMERAL_PERSISTENCE", "0");
    vi.stubEnv("MP_CLOUD_GATEWAY_URL", "");
    try {
      const response = await catalog(new Request("http://localhost/api/mp/v1/catalog/products"));
      expect(response.status).toBe(503);
      const detail = await product(new Request("http://localhost/api/mp/v1/catalog/products/rock_blend_1"), {
        params: Promise.resolve({ productId: "rock_blend_1" }),
      });
      expect(detail.status).toBe(503);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("serves demo catalog without login and blocks cross-customer order reads", async () => {
    const listed = await catalog(new Request("http://localhost/api/mp/v1/catalog/products"));
    expect(listed.status).toBe(200);
    const catalogJson = await listed.json();
    expect(catalogJson.value.menuLabel).toBe("售价清单");
    expect(catalogJson.value.items).toContainEqual(expect.objectContaining({
      productId: "rock_blend_1", availability: "out_of_stock",
    }));
    expect(findForbiddenKeys(catalogJson)).toEqual([]);
    expect(findForbiddenJsonTokens(JSON.stringify(catalogJson))).toEqual([]);

    const loginA = await previewLogin(
      jsonRequest("http://localhost/api/mp/v1/auth/preview-login", { previewSubject: "route-a" }),
    );
    const loginB = await previewLogin(
      jsonRequest("http://localhost/api/mp/v1/auth/preview-login", { previewSubject: "route-b" }),
    );
    const bodyA = await loginA.json();
    const bodyB = await loginB.json();
    const sessionA = bodyA.value.session as string;
    const sessionB = bodyB.value.session as string;

    const address = await createAddress(
      jsonRequest(
        "http://localhost/api/mp/v1/addresses",
        {
          name: "陈一",
          phone: "13800138000",
          province: "上海市",
          city: "上海市",
          district: "徐汇区",
          detail: "演示路 1 号",
          isDefault: true,
        },
        { authorization: `Bearer ${sessionA}`, "idempotency-key": "route-addr-01" },
      ),
    );
    const addressBody = await address.json();
    const unmapped = await createOrder(
      jsonRequest(
        "http://localhost/api/mp/v1/orders",
        {
          items: [{ skuId: "rock_blend_1_227", quantity: 1, unitPriceMinor: 100 }],
          addressId: addressBody.value.address.id,
          expectedTotalMinor: 4580,
        },
        { authorization: `Bearer ${sessionA}`, "idempotency-key": "route-order-01" },
      ),
    );
    expect(unmapped.status).toBe(422);

    const ledger = getRetailLedger();
    const now = "2026-12-02T00:00:00.000Z";
    ledger.db
      .prepare(
        `INSERT INTO products (id, owner_id, code, name, is_demo, created_at, updated_at)
         VALUES ('prod-route', 'local-studio', 'prod-route', '内部商品', 0, ?, ?)`,
      )
      .run(now, now);
    ledger.db
      .prepare(
        `INSERT INTO skus (id, owner_id, product_id, code, name, net_weight_grams, unit_label, created_at, updated_at)
         VALUES ('sku-route', 'local-studio', 'prod-route', 'sku-route', '内部规格', 227, '袋', ?, ?)`,
      )
      .run(now, now);
    ledger.db
      .prepare(
        `INSERT INTO finished_lots (
           id, owner_id, sku_id, lot_code, quality_status, on_hand_bags, pending_bags, released_bags,
           rejected_bags, quarantined_bags, reserved_bags, is_demo, created_at, updated_at
         ) VALUES ('lot-route', 'local-studio', 'sku-route', 'lot-route', 'released', 2, 0, 2, 0, 0, 0, 0, ?, ?)`,
      )
      .run(now, now);
    expect(
      ledger.bindCatalogSku({ mpSkuId: "rock_blend_1_227", productId: "prod-route", skuId: "sku-route" }).ok,
    ).toBe(true);
    const refreshed = await catalog(new Request("http://localhost/api/mp/v1/catalog/products"));
    expect((await refreshed.json()).value.items).toContainEqual(expect.objectContaining({
      productId: "rock_blend_1", availability: "in_stock",
    }));
    const detail = await product(new Request("http://localhost/api/mp/v1/catalog/products/rock_blend_1"), {
      params: Promise.resolve({ productId: "rock_blend_1" }),
    });
    expect((await detail.json()).value.product.skus).toEqual(expect.arrayContaining([
      expect.objectContaining({ skuId: "rock_blend_1_227", availability: "in_stock" }),
      expect.objectContaining({ skuId: "rock_blend_1_454", availability: "out_of_stock" }),
    ]));

    const created = await createOrder(
      jsonRequest(
        "http://localhost/api/mp/v1/orders",
        {
          items: [{ skuId: "rock_blend_1_227", quantity: 1, unitPriceMinor: 100 }],
          addressId: addressBody.value.address.id,
          expectedTotalMinor: 4580,
        },
        { authorization: `Bearer ${sessionA}`, "idempotency-key": "route-order-02" },
      ),
    );
    expect(created.status).toBe(201);
    const orderBody = await created.json();
    expect(orderBody.value.order.totalText).toBe("¥45.80");
    expect(orderBody.value.order.items[0].unitPriceMinor).toBe(4580);
    expect(orderBody.value.order.publicStage).toBe("已下单");

    const foreign = await getOrder(
      new Request("http://localhost/api/mp/v1/orders/" + orderBody.value.order.id, {
        headers: { authorization: `Bearer ${sessionB}` },
      }),
      { params: Promise.resolve({ id: orderBody.value.order.id as string }) },
    );
    expect(foreign.status).toBe(404);
    const ownList = await listOrders(
      new Request("http://localhost/api/mp/v1/orders", {
        headers: { authorization: `Bearer ${sessionB}` },
      }),
    );
    const ownJson = await ownList.json();
    expect(ownJson.value.items).toEqual([]);

    const members = await getMembers(
      new Request("http://localhost/api/studio/members", {
        headers: { authorization: `Bearer ${sessionA}` },
      }),
    );
    expect(members.status).toBe(403);
    const membersJson = await members.json();
    expect(JSON.stringify(membersJson)).not.toContain("阿诚");
    expect(JSON.stringify(membersJson)).not.toContain("cheng@sanxiongdi.local");
    expect(findForbiddenKeys(membersJson)).toEqual([]);
  });
});
