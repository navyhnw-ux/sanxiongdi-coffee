import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listOfficialMenuSkus, proveCatalogBinding } from "./catalog-map";

describe("official menu binding", () => {
  it("keeps the official price and refuses a different net weight", () => {
    const proved = proveCatalogBinding("rock_blend_1_227", "prod-real", {
      skuId: "sku-real",
      productId: "prod-real",
      netWeightGrams: 227,
      unitLabel: "袋",
    });
    expect(proved.ok).toBe(true);
    if (!proved.ok) return;
    expect(proved.value.priceMinor).toBe(4580);
    expect(proved.value.internalSkuId).toBe("sku-real");

    const mismatch = proveCatalogBinding("rock_blend_1_227", "prod-real", {
      skuId: "sku-other",
      productId: "prod-real",
      netWeightGrams: 250,
      unitLabel: "袋",
    });
    expect(mismatch.ok).toBe(false);
    if (mismatch.ok) return;
    expect(mismatch.error.code).toBe("PRODUCT_UNAVAILABLE");
  });

  it("does not accept an unknown menu id", () => {
    const missing = proveCatalogBinding("rock_blend_by_name", "prod-real", {
      skuId: "sku-real",
      productId: "prod-real",
      netWeightGrams: 227,
      unitLabel: "袋",
    });
    expect(missing.ok).toBe(false);
  });

  it("records every official sku price in the unapplied draft", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/drafts/20261202_mp_cloud_orders_inventory_logistics.sql"),
      "utf8",
    );
    for (const sku of listOfficialMenuSkus()) {
      expect(sql).toContain(
        `('${sku.mpSkuId}', '${sku.mpProductId}', '${sku.productName}', '${sku.skuName}', ${sku.netWeightGrams}, '${sku.unitLabel}', ${sku.priceMinor}`,
      );
    }
    expect(listOfficialMenuSkus()).toHaveLength(19);
    expect(listOfficialMenuSkus().find((sku) => sku.mpSkuId === "blind_box_18x4")?.priceMinor).toBe(1990);
  });
});
