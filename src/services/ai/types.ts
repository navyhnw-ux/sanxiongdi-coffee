import type { Result } from "@/domain/result";

/** 袋标 OCR 回填草稿（须用户确认后才入库） */
export type LabelOcrDraft = {
  supplierName: string | null;
  supplierLotCode: string | null;
  profileName: string | null;
  originCountry: string | null;
  region: string | null;
  processMethod: string | null;
  variety: string | null;
  moisturePercent: number | null;
  /** 0–1 */
  confidence: number;
  rawText: string;
  /** configured = 已接模型；demo = 演示草稿；unavailable = 未配置 */
  source: "configured" | "demo" | "unavailable";
};

export type AiProvider = {
  ocrBagLabel(input: {
    bytes: Uint8Array;
    mimeType: string;
    fileName?: string;
  }): Promise<Result<LabelOcrDraft>>;
};
