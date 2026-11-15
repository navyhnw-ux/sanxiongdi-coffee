import { describe, expect, it } from "vitest";
import { explainDomainError, explainHttpFailure } from "./domain-errors";

describe("explainDomainError", () => {
  it("maps LARGE_DATA_GAP to RoR business reason", () => {
    expect(explainDomainError("LARGE_DATA_GAP")).toContain("RoR");
    expect(explainDomainError("LARGE_DATA_GAP")).toContain("缺口");
  });

  it("falls back to message when code unknown", () => {
    expect(explainDomainError("NOPE", "自定义原因")).toBe("自定义原因");
  });
});

describe("explainHttpFailure", () => {
  it("does not expose bare 500", () => {
    const text = explainHttpFailure(500);
    expect(text).not.toMatch(/^500$/);
    expect(text).toContain("服务暂时不可用");
  });
});
