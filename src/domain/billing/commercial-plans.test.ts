import { describe, expect, it } from "vitest";
import { COMMERCIAL_PLAN_CODES, COMMERCIAL_PLANS, COMMERCIAL_FEATURES,
  COMMERCIAL_ADDONS, RECOMMENDED_COMMERCIAL_PLAN, commercialFeatureLevel, advertisedPriceMinor } from "./commercial-plans";

describe("commercial V1 proposal contract (not live authorization)", () => {
  it("matches confirmed price and member/workspace tiers", () => {
    expect(COMMERCIAL_PLAN_CODES.map(p => advertisedPriceMinor(p, "monthly"))).toEqual([0, 3900, 9900, 29900]);
    expect(COMMERCIAL_PLAN_CODES.map(p => advertisedPriceMinor(p, "yearly"))).toEqual([0, 39800, 99800, 299800]);
    expect(COMMERCIAL_PLAN_CODES.map(p => COMMERCIAL_PLANS[p].members)).toEqual([1, 1, 5, 15]);
    expect(COMMERCIAL_PLAN_CODES.map(p => COMMERCIAL_PLANS[p].workspaces)).toEqual([1, 1, 1, 3]);
    expect(RECOMMENDED_COMMERCIAL_PLAN).toBe("professional");
  });
  it("only free has limits on bean archives and monthly roasts", () => {
    expect(COMMERCIAL_PLANS.free.greenBeanLimit).toBe(10);
    expect(COMMERCIAL_PLANS.free.monthlyRoastLimit).toBe(10);
    for (const p of ["lite", "professional", "business"] as const) {
      expect(COMMERCIAL_PLANS[p].greenBeanLimit).toBeNull();
      expect(COMMERCIAL_PLANS[p].monthlyRoastLimit).toBeNull();
    }
  });
  it("separates basic, optional and included features", () => {
    expect(commercialFeatureLevel("free", "curveAnalysis")).toBe("basic");
    expect(commercialFeatureLevel("free", "inventory")).toBe("unavailable");
    expect(commercialFeatureLevel("lite", "batchCost")).toBe("included");
    expect(commercialFeatureLevel("lite", "orders")).toBe("unavailable");
    expect(commercialFeatureLevel("professional", "ipadCounter")).toBe("included");
    expect(commercialFeatureLevel("professional", "wechatStorefront")).toBe("optional");
    expect(commercialFeatureLevel("business", "wechatStorefront")).toBe("included");
    expect(commercialFeatureLevel("business", "openApi")).toBe("included");
    expect(COMMERCIAL_ADDONS.wechatStorefront.priceMinor).toBe(59900);
    for (const p of COMMERCIAL_PLAN_CODES) for (const f of COMMERCIAL_FEATURES) {
      expect(["basic", "included", "unavailable", "optional"]).toContain(commercialFeatureLevel(p, f));
    }
  });
});
