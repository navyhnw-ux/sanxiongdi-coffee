import { describe, expect, it } from "vitest";
import { externalOrderStatus } from "./status";
import { formatCnyMinor } from "./money";
import { assertExpectedTotal, parseOrderItems, quoteFromCatalog, type CatalogSku } from "./pricing";
import { findForbiddenJsonTokens, findForbiddenKeys } from "./whitelist";
import { exchangeWechatCode, previewAuthAllowed } from "./wx-login";
import { isMiniProgramAuthorization, isMiniProgramBffPath } from "./access";
import { findMenuProduct, toPublicProductDetail } from "./menu-catalog";

const sku: CatalogSku = {
  skuId: "demo_bean_a_250",
  productId: "demo_bean_a",
  productName: "演示豆 A",
  name: "250g 袋装",
  netWeightGrams: 250,
  unitLabel: "袋",
  priceMinor: 6800,
  availability: "in_stock",
  minOrderQty: 1,
};

describe("mp domain", () => {
  it("formats server money and maps draft orders to 待商家确认", () => {
    expect(formatCnyMinor(6800)).toBe("¥68.00");
    expect(externalOrderStatus({ status: "draft", channel: "miniprogram" })).toBe("待商家确认");
    expect(externalOrderStatus({ status: "cancelled", channel: "miniprogram" })).toBe("已取消");
  });

  it("drops client prices when quoting", () => {
    const parsed = parseOrderItems([
      { skuId: sku.skuId, quantity: 2, unitPriceMinor: 1, priceMinor: 1 },
    ]);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const quote = quoteFromCatalog(() => sku, parsed.value);
    expect(quote.ok).toBe(true);
    if (!quote.ok) return;
    expect(quote.value.totalMinor).toBe(13600);
    expect(quote.value.lines[0]?.unitPriceMinor).toBe(6800);
    const changed = assertExpectedTotal(quote.value, 1);
    expect(changed.ok).toBe(false);
    if (changed.ok) return;
    expect(changed.error.code).toBe("PRICE_CHANGED");
  });

  it("publishes the menu bake name and hides recipe fields", () => {
    const yirga = findMenuProduct("ethiopia_yirgacheffe");
    const kitano = findMenuProduct("kitano_blend");
    const box = findMenuProduct("blind_box");
    expect(yirga?.bakeLevel).toBe("浅烘焙");
    expect(kitano && toPublicProductDetail(kitano).bakeLevel).toBe("黄金中烘");
    expect(kitano && toPublicProductDetail(kitano)).not.toHaveProperty("description");
    expect(box && toPublicProductDetail(box).description).toContain("不是四选一");
    expect(box && toPublicProductDetail(box).skus[0]?.priceMinor).toBe(1990);
    const detail = toPublicProductDetail(yirga!);
    expect(detail).not.toHaveProperty("farm");
    expect(findForbiddenKeys(detail)).toEqual([]);
  });

  it("does not call WeChat when AppID is absent", async () => {
    let called = false;
    const result = await exchangeWechatCode("code", {}, async () => {
      called = true;
      throw new Error("should not fetch");
    });
    expect(called).toBe(false);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("WX_LOGIN_FAILED");
    expect(result.error.message).not.toMatch(/wx[a-z0-9]{10,}/i);
  });

  it("keeps preview auth off in production unless explicitly enabled", () => {
    expect(previewAuthAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(previewAuthAllowed({ NODE_ENV: "production", MP_PREVIEW_AUTH: "1" })).toBe(true);
    expect(previewAuthAllowed({ NODE_ENV: "test" })).toBe(true);
  });

  it("separates mini-program paths from studio APIs", () => {
    expect(isMiniProgramBffPath("/api/mp/v1/orders")).toBe(true);
    expect(isMiniProgramBffPath("/api/studio/members")).toBe(false);
    expect(isMiniProgramBffPath("/api/orders")).toBe(false);
    expect(isMiniProgramBffPath("/tablet")).toBe(false);
    expect(isMiniProgramAuthorization("Bearer mps_abc")).toBe(true);
    expect(isMiniProgramAuthorization("Bearer studio-token")).toBe(false);
    expect(findForbiddenJsonTokens(JSON.stringify({ session: "mps_abc" }))).toEqual([]);
  });
});
