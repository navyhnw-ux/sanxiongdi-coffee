import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { findForbiddenJsonTokens, findForbiddenKeys } from "@/domain/mp/whitelist";
import { MpGateway } from "./gateway";
import { MpPreviewStore } from "./store";

const addressBody = {
  name: "陈一",
  phone: "13800138000",
  province: "上海市",
  city: "上海市",
  district: "徐汇区",
  detail: "演示路 1 号",
  isDefault: true,
};

function gateway() {
  return new MpGateway(new MpPreviewStore({ rateLimit: false, now: () => Date.parse("2026-12-01T00:00:00Z") }));
}

function login(app: MpGateway, subject: string) {
  const result = app.previewLogin(
    { previewSubject: subject, nickname: subject },
    { NODE_ENV: "test" },
    "127.0.0.1",
  );
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("login failed");
  return result.value;
}

function auth(session: string) {
  return `Bearer ${session}`;
}

function place(app: MpGateway, session: string, key: string, extra: Record<string, unknown> = {}) {
  const created = app.createAddress(auth(session), addressBody, `${key}-addr`);
  expect(created.ok).toBe(true);
  if (!created.ok) throw new Error("address failed");
  const preview = app.previewOrder(auth(session), {
    items: [{ skuId: "rock_blend_1_227", quantity: 2, unitPriceMinor: 1 }],
    addressId: created.value.address.id,
  });
  expect(preview.ok).toBe(true);
  if (!preview.ok) throw new Error("preview failed");
  return app.createOrder(
    auth(session),
    {
      items: [{ skuId: "rock_blend_1_227", quantity: 2, unitPriceMinor: 1, priceMinor: 1 }],
      addressId: created.value.address.id,
      buyerNote: "少放单",
      expectedTotalMinor: preview.value.totalMinor,
      ...extra,
    },
    key,
  );
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    if (!full.endsWith(".ts") || full.endsWith(".test.ts")) return [];
    return [full];
  });
}

describe("mp preview gateway", () => {
  it("ignores tampered prices and recomputes from the catalog", () => {
    const app = gateway();
    const session = login(app, "buyer-a");
    const created = app.createAddress(auth(session.session), addressBody, "addr-key-01");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const rejected = app.createOrder(
      auth(session.session),
      {
        items: [{ skuId: "rock_blend_1_227", quantity: 2, unitPriceMinor: 1 }],
        addressId: created.value.address.id,
        expectedTotalMinor: 1,
      },
      "order-key-01",
    );
    expect(rejected.ok).toBe(false);
    if (rejected.ok) return;
    expect(rejected.error.code).toBe("PRICE_CHANGED");
    expect(rejected.error.details).toMatchObject({ totalMinor: 9160, totalText: "¥91.60" });
    expect(app.store.orders.size).toBe(0);

    const accepted = app.createOrder(
      auth(session.session),
      {
        items: [{ skuId: "rock_blend_1_227", quantity: 2, unitPriceMinor: 1 }],
        addressId: created.value.address.id,
        expectedTotalMinor: 9160,
      },
      "order-key-02",
    );
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    expect(accepted.value.order.items[0]?.unitPriceMinor).toBe(4580);
    expect(accepted.value.order.totalMinor).toBe(9160);
    expect(accepted.value.order.publicStage).toBe("已下单");
    expect(accepted.value.order.paymentStatus).toBe("offline_pending");
    expect(accepted.value.order.externalStatus).toBe("待商家确认");
    expect(accepted.value.order.paymentStatusLabel).not.toContain("已支付");
  });

  it("creates one order when the same idempotency key is replayed", () => {
    const app = gateway();
    const session = login(app, "buyer-b");
    const first = place(app, session.session, "order-key-same");
    const second = place(app, session.session, "order-key-same");
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(second.value.idempotent).toBe(true);
    expect(second.value.order.id).toBe(first.value.order.id);
    expect(app.store.orders.size).toBe(1);

    const addresses = app.listAddresses(auth(session.session));
    expect(addresses.ok).toBe(true);
    if (!addresses.ok) return;
    const mismatch = app.createOrder(
      auth(session.session),
      {
        items: [{ skuId: "rock_blend_1_454", quantity: 1 }],
        addressId: addresses.value.items[0]?.id,
        expectedTotalMinor: 6600,
      },
      "order-key-same",
    );
    expect(mismatch.ok).toBe(false);
    if (mismatch.ok) return;
    expect(mismatch.error.code).toBe("IDEMPOTENCY_MISMATCH");
    expect(app.store.orders.size).toBe(1);
  });

  it("returns 404 when another customer reads the order", () => {
    const app = gateway();
    const owner = login(app, "owner-one");
    const other = login(app, "owner-two");
    const created = place(app, owner.session, "order-key-own");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const read = app.getOrder(auth(other.session), created.value.order.id);
    const cancel = app.cancelOrder(auth(other.session), created.value.order.id, "cancel-key-01");
    const shipments = app.shipments(auth(other.session), created.value.order.id);
    expect(read.ok).toBe(false);
    expect(cancel.ok).toBe(false);
    expect(shipments.ok).toBe(false);
    if (!read.ok) expect(read.error.code).toBe("NOT_FOUND");
    if (!cancel.ok) expect(cancel.error.code).toBe("NOT_FOUND");
    if (!shipments.ok) expect(shipments.error.code).toBe("NOT_FOUND");
    const own = app.getOrder(auth(owner.session), created.value.order.id);
    expect(own.ok).toBe(true);
  });

  it("keeps internal fields out of public JSON", async () => {
    const app = gateway();
    const session = login(app, "buyer-c");
    const catalog = app.catalog({});
    const detail = app.product("kitano_blend");
    const home = app.home();
    const order = place(app, session.session, "order-key-white");
    const wx = await app.wxLogin(
      { code: "preview-code" },
      { appId: "wx-test-app", appSecret: "super-secret-value" },
      "127.0.0.1",
      async () =>
        new Response(
          JSON.stringify({
            openid: "openid-demo",
            session_key: "session-key-must-stay",
          }),
          { status: 200 },
        ),
    );
    const payloads = [catalog, detail, home, order, wx, app.me(auth(session.session)), app.studioMembers()];
    for (const payload of payloads) {
      const json = JSON.stringify(payload);
      expect(findForbiddenKeys(payload)).toEqual([]);
      expect(findForbiddenJsonTokens(json)).toEqual([]);
      expect(json).not.toContain("super-secret-value");
      expect(json).not.toContain("session-key-must-stay");
    }
    expect(catalog.ok && catalog.value.menuLabel).toBe("售价清单");
    expect(catalog.ok && catalog.value.items).toHaveLength(7);
    expect(wx.ok).toBe(true);
    if (!wx.ok) return;
    expect(wx.value.account).not.toHaveProperty("sessionKey");
    expect(wx.value.account.kind).toBe("consumer");
    expect(wx.value.account).not.toHaveProperty("role");
  });

  it("lets the merchant advance public stages and hide a menu item", () => {
    const app = gateway();
    const session = login(app, "buyer-stage");
    const created = place(app, session.session, "order-key-stage");
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const skipped = app.merchantAdvance(created.value.order.id, "烘焙完成");
    expect(skipped.ok).toBe(false);
    const accepted = app.merchantAdvance(created.value.order.id, "已接单");
    expect(accepted.ok).toBe(true);
    const seen = app.getOrder(auth(session.session), created.value.order.id);
    expect(seen.ok).toBe(true);
    if (!seen.ok) return;
    expect(seen.value.order.externalStatus).toBe("已接单");
    expect(seen.value.order.stages.map((stage) => stage.reached)).toEqual([true, true, false, false, false]);
    expect(JSON.stringify(seen.value.order)).not.toContain("cupping");
    const hidden = app.merchantSetOffered("ethiopia_yirgacheffe", false);
    expect(hidden.ok).toBe(true);
    expect(app.product("ethiopia_yirgacheffe").ok).toBe(false);
    const listed = app.catalog({});
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.value.items.some((item) => item.productId === "ethiopia_yirgacheffe")).toBe(false);
  });

  it("does not let a consumer identity read studio members", () => {
    const app = gateway();
    const session = login(app, "buyer-d");
    const denied = app.studioMembers();
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.error.code).toBe("FORBIDDEN");
    const me = app.me(auth(session.session));
    expect(me.ok).toBe(true);
    if (!me.ok) return;
    expect(me.value.account.kind).toBe("consumer");
    expect(JSON.stringify(me.value)).not.toContain("studio_members");
    expect(JSON.stringify(me.value)).not.toContain("owner");
  });

  it("keeps the consumer mini-program implementation off employee Supabase auth and service role", () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const staffRoot = path.join(root, "app/api/mp/staff");
    const files = [
      ...walk(path.join(root, "domain/mp")),
      ...walk(path.join(root, "services/mp")),
      ...walk(path.join(root, "app/api/mp")).filter(file => !file.startsWith(staffRoot + path.sep)),
    ];
    const source = files
      .filter((file) => !file.endsWith(`${path.sep}whitelist.ts`))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    expect(source).not.toMatch(
      /handle_new_user|SUPABASE_SERVICE_ROLE|createServerSupabaseClient|withStudioDb|studioApi\(|\.auth\.signUp\(/,
    );
    expect(source).not.toMatch(/@\/lib\/mp-staff|staffClient\(/);
    expect(source).toContain("assertNoServiceRoleInEnv");
  });

  it("lets only the isolated staff auth endpoint use Supabase signup, without service roles or Web cookie sessions", () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
    const staffRoot = path.join(root, "app/api/mp/staff");
    const authRoute = path.join(staffRoot, "v1/auth/route.ts");
    const files = [...walk(staffRoot), ...walk(path.join(root, "lib/mp-staff"))];
    const all = files.map(file => readFileSync(file, "utf8")).join("\n");
    expect(all).not.toMatch(/handle_new_user|SUPABASE_SERVICE_ROLE|createServerSupabaseClient|withStudioDb|studioApi\(/);
    expect(all).toContain("assertNoServiceRoleInEnv");
    expect(all).toContain("authenticateStaff");
    expect(readFileSync(authRoute, "utf8")).toMatch(/\.auth\.signUp\(/);
    const other = files.filter(file => file !== authRoute).map(file => readFileSync(file,"utf8")).join("\n");
    expect(other).not.toMatch(/\.auth\.signUp\(/);
  });
});
