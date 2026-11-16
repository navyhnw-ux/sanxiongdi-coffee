import { describe, expect, it } from "vitest";
import {
  isNavLeafActive,
  isPrimaryTabActive,
  resolvePrimaryNavId,
} from "./nav-ia";

const groups = [
  { id: "workbench", items: [{ href: "/" }] },
  {
    id: "production",
    items: [
      { href: "/production/roasts" },
      { href: "/production/compare" },
      { href: "/production/cupping" },
      { href: "/production/recipes" },
    ],
  },
  {
    id: "inventory",
    items: [{ href: "/inventory" }, { href: "/inventory/movements" }],
  },
  {
    id: "commerce",
    items: [{ href: "/commerce/orders" }, { href: "/commerce/shipments" }],
  },
  {
    id: "settings",
    items: [{ href: "/settings/studio" }],
  },
];

describe("nav-ia / PRD 一级入口", () => {
  it("首页仅激活工作台，不激活生产", () => {
    expect(resolvePrimaryNavId("/", groups)).toBe("workbench");
    expect(isNavLeafActive("/", "/")).toBe(true);
    expect(isNavLeafActive("/production/roasts", "/")).toBe(false);
  });

  it("曲线/杯测/配方归生产一级", () => {
    expect(resolvePrimaryNavId("/production/compare", groups)).toBe(
      "production",
    );
    expect(resolvePrimaryNavId("/production/cupping/new", groups)).toBe(
      "production",
    );
    expect(resolvePrimaryNavId("/production/recipes", groups)).toBe(
      "production",
    );
  });

  it("库存与经营互斥", () => {
    expect(resolvePrimaryNavId("/inventory/movements", groups)).toBe(
      "inventory",
    );
    expect(resolvePrimaryNavId("/commerce/orders", groups)).toBe("commerce");
  });

  it("手机底栏工作台仅在 / 高亮", () => {
    expect(
      isPrimaryTabActive("/", "workbench", "/", "workbench"),
    ).toBe(true);
    expect(
      isPrimaryTabActive("/production/roasts", "workbench", "/", "production"),
    ).toBe(false);
  });
});
