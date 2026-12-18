import { describe, expect, it } from "vitest";
import { checkoutSelection } from "./checkout-selection";
import { isBareShellPath } from "@/lib/bare-shell-path";

describe("public pricing and purchase preparation", () => {
  it("validates exactly the three paid plans and two durations", () => {
    for (const plan of ["lite","professional","business"]) for (const period of ["monthly","yearly"]) {
      expect(checkoutSelection(plan,period)).toEqual({plan,period});
    }
    for (const plan of ["free","admin","",undefined,["lite"],"../business"]) expect(checkoutSelection(plan,"monthly")).toBeNull();
    for (const period of ["","lifetime",["yearly"],undefined]) expect(checkoutSelection("professional",period)).toBeNull();
  });
  it("public pricing uses the bare shell only at its exact path", () => {
    expect(isBareShellPath("/pricing")).toBe(true);
    expect(isBareShellPath("/pricing/other")).toBe(false);
    expect(isBareShellPath("/settings/studio/membership/purchase")).toBe(false);
  });
});
