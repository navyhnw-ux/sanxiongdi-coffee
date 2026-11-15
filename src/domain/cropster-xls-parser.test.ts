import fs from "node:fs";
import path from "node:path";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { parseCropsterXls } from "./cropster-xls-parser";

describe("cropster-xls-parser", () => {
  it("parses demo fixture sheets into BT/ET samples and events", () => {
    const buf = fs.readFileSync(
      path.join(process.cwd(), "fixtures/curves/cropster-demo-roast.xls"),
    );
    const parsed = parseCropsterXls(buf);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.value.samples.length).toBeGreaterThan(50);
    expect(parsed.value.samples[0]?.btC).not.toBeNull();
    expect(parsed.value.samples.some((s) => s.etC != null)).toBe(true);
    expect(parsed.value.importedEvents.some((e) => e.type === "charge")).toBe(
      true,
    );
    expect(parsed.value.importedEvents.some((e) => e.type === "drop")).toBe(
      true,
    );
    expect(parsed.value.notes.some((n) => n.includes("未宣称"))).toBe(true);
  });

  it("returns Chinese business error when BT sheet missing", () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([["a", "b"]]),
      "Other",
    );
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xls" }) as Buffer;
    const parsed = parseCropsterXls(buf);
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.error.message).toContain("豆温");
  });
});
