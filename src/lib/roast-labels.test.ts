import { describe, expect, it } from "vitest";
import { roastStatusChipTone, ROAST_STATUS_LABEL } from "./roast-labels";

describe("roastStatusChipTone", () => {
  it("覆盖全部状态且带可读文案", () => {
    expect(roastStatusChipTone("draft")).toBe("idle");
    expect(roastStatusChipTone("ready")).toBe("warn");
    expect(roastStatusChipTone("roasting")).toBe("pass");
    expect(roastStatusChipTone("awaiting_review")).toBe("warn");
    expect(roastStatusChipTone("completed")).toBe("pass");
    expect(roastStatusChipTone("cancelled")).toBe("hold");
    expect(ROAST_STATUS_LABEL.roasting).toBe("烘焙中");
  });
});
