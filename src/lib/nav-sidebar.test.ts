import { describe, expect, it } from "vitest";
import { isSidebarGroupOpen, togglePeekedOpen } from "./nav-sidebar";

describe("nav-sidebar 展开策略", () => {
  it("工作台恒开；激活组展开；其它默认折叠", () => {
    expect(isSidebarGroupOpen("workbench", "workbench", {})).toBe(true);
    expect(isSidebarGroupOpen("production", "workbench", {})).toBe(false);
    expect(isSidebarGroupOpen("inventory", "workbench", {})).toBe(false);
    expect(isSidebarGroupOpen("commerce", "workbench", {})).toBe(false);
    expect(isSidebarGroupOpen("production", "production", {})).toBe(true);
  });

  it("非激活组可 Peek 展开", () => {
    expect(
      isSidebarGroupOpen("inventory", "production", { inventory: true }),
    ).toBe(true);
    expect(
      togglePeekedOpen("inventory", "production", {}),
    ).toEqual({ inventory: true });
    expect(
      togglePeekedOpen("production", "production", { inventory: true }),
    ).toEqual({ inventory: true });
  });
});
