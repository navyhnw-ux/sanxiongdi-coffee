import { describe, expect, it } from "vitest";
import { canOpenAdmin, canSettleCounter, defaultTabletScene, tabletNav } from "./tablet-scene";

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

  it("只有老板和管理能进概况，只读不能结算", () => {
    expect(canOpenAdmin("owner")).toBe(true);
    expect(canOpenAdmin("manager")).toBe(true);
    expect(canOpenAdmin("roaster")).toBe(false);
    expect(tabletNav("admin", "owner").map((item) => item.label)).toEqual([
      "概况",
      "库存",
      "异常与杯测",
      "生产进度",
      "销售",
    ]);
    expect(tabletNav("admin", "roaster").some((item) => item.label === "销售")).toBe(false);
    expect(canSettleCounter("viewer")).toBe(false);
    expect(canSettleCounter("roaster")).toBe(true);
    expect(canSettleCounter(null)).toBe(false);
  });
});

it("routes sales operators to the counter without admin privileges", () => {
  expect(defaultTabletScene("sales")).toBe("floor");
  expect(canSettleCounter("sales")).toBe(true);
  expect(canOpenAdmin("sales")).toBe(false);
});
