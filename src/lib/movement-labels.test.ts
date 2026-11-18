import { describe, expect, it } from "vitest";
import { movementTypeLabel } from "./movement-labels";

describe("movementTypeLabel", () => {
  it("映射常见类型，未知保留原文", () => {
    expect(movementTypeLabel("goods_receipt")).toBe("生豆入库");
    expect(movementTypeLabel("roast_issue")).toBe("烘焙领料");
    expect(movementTypeLabel("custom_x")).toBe("custom_x");
  });
});
