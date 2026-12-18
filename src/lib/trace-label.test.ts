import { describe, expect, it } from "vitest";
import { makeTraceLabel } from "./trace-label";

describe("batch trace label", () => {
  const code = "FmR8FCHt7OsxG0RGakeFqA";

  it("keeps the stable code and physical print size without inserting markup from lot fields", () => {
    const label = makeTraceLabel({ code, batch: "<PACK-001>", product: "A&B" });
    expect(label).toContain('width="60mm" height="40mm"');
    expect(label).toContain("&lt;PACK-001&gt;");
    expect(label).toContain("A&amp;B");
    expect(label).toContain(code);
    expect(label).toContain("<path d=");
    expect(label).not.toContain("<PACK-001>");
    expect(makeTraceLabel({ code, batch: "<PACK-001>", product: "A&B" })).toBe(label);
  });

  it("rejects URLs and private IDs in place of a public token", () => {
    expect(() => makeTraceLabel({ code: "https://example.com", batch: "QA" })).toThrow();
    expect(() => makeTraceLabel({ code: "finished-lot-1", batch: "QA" })).toThrow();
  });
});
