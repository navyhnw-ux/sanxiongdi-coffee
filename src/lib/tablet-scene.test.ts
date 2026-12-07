import { describe, expect, it } from "vitest";
import { canSettleCounter, defaultTabletScene, tabletNav } from "./tablet-scene";

describe("平板场景", () => {
  it("管理和老板默认门店，烘豆师与只读默认生产", () => {
    expect(defaultTabletScene("owner")).toBe("floor");
    expect(defaultTabletScene("manager")).toBe("floor");
    expect(defaultTabletScene("roaster")).toBe("roast");
    expect(defaultTabletScene("viewer")).toBe("roast");
    expect(defaultTabletScene(null)).toBe("roast");
  });

  it("两个场景的导航不混放", () => {
    expect(tabletNav("floor").map((item) => item.label)).toEqual([
      "门店",
      "称重销售",
      "现场订单",
      "预烘焙",
      "库存",
      "扫码",
    ]);
    expect(tabletNav("roast").map((item) => item.href)).toContain("/tablet/quality");
    expect(tabletNav("roast").some((item) => item.href === "/tablet/counter")).toBe(false);
  });

  it("只读不能结算", () => {
    expect(canSettleCounter("viewer")).toBe(false);
    expect(canSettleCounter("roaster")).toBe(true);
    expect(canSettleCounter(null)).toBe(false);
  });
});
