import { describe, expect, it } from "vitest";
import {
  ensureActiveGroupOpen,
  isSidebarGroupOpen,
  toggleManualOpen,
} from "./nav-sidebar";

describe("nav-sidebar 展开策略", () => {
  it("工作台恒开；未手动时仅激活组展开", () => {
    expect(isSidebarGroupOpen("workbench", "workbench", {})).toBe(true);
    expect(isSidebarGroupOpen("production", "workbench", {})).toBe(false);
    expect(isSidebarGroupOpen("inventory", "workbench", {})).toBe(false);
    expect(isSidebarGroupOpen("commerce", "workbench", {})).toBe(false);
    expect(isSidebarGroupOpen("production", "production", {})).toBe(true);
  });

  it("手动折叠/展开覆盖默认", () => {
    expect(
      isSidebarGroupOpen("production", "production", { production: false }),
    ).toBe(false);
    expect(
      isSidebarGroupOpen("inventory", "production", { inventory: true }),
    ).toBe(true);
  });

  it("toggle 与 ensureActive", () => {
    expect(toggleManualOpen("production", true, {})).toEqual({
      production: false,
    });
    expect(ensureActiveGroupOpen("inventory", { production: false })).toEqual({
      production: false,
      inventory: true,
    });
  });
});
