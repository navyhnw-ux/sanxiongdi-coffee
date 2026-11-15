import { describe, expect, it } from "vitest";
import {
  demoLabelOcrDraft,
  parseLabelOcrModelJson,
} from "@/services/ai/label-ocr";

describe("label OCR", () => {
  it("demo draft is marked demo and never looks like live OCR", () => {
    const d = demoLabelOcrDraft();
    expect(d.source).toBe("demo");
    expect(d.supplierLotCode).toMatch(/^DEMO-/);
    expect(d.rawText).toMatch(/演示/);
  });

  it("parses model JSON and fenced JSON", () => {
    const plain = parseLabelOcrModelJson(
      JSON.stringify({
        supplierName: "Acme",
        supplierLotCode: "LOT-1",
        profileName: null,
        originCountry: "肯尼亚",
        region: null,
        processMethod: "水洗",
        variety: null,
        moisturePercent: 10.5,
        confidence: 0.8,
        rawText: "Kenya AA",
      }),
    );
    expect(plain.ok).toBe(true);
    if (plain.ok) {
      expect(plain.value.supplierLotCode).toBe("LOT-1");
      expect(plain.value.moisturePercent).toBe(10.5);
    }

    const fenced = parseLabelOcrModelJson(
      "```json\n{\"supplierLotCode\":\"X\",\"originCountry\":null,\"moisturePercent\":null}\n```",
    );
    expect(fenced.ok).toBe(true);
    if (fenced.ok) expect(fenced.value.supplierLotCode).toBe("X");
  });

  it("rejects invalid model payload", () => {
    expect(parseLabelOcrModelJson("not-json").ok).toBe(false);
  });
});
