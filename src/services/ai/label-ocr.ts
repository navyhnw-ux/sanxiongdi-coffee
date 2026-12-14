import { productionRequiresAuth } from "@/lib/supabase/env";
import { err, ok, type Result } from "@/domain/result";
import { allowDemoLabelOcr, getAiGatewayConfig } from "@/services/ai/env";
import type { LabelOcrDraft } from "@/services/ai/types";

/** 演示袋标草稿：标明 source=demo，禁止被当成真实识别结果 */
export function demoLabelOcrDraft(): LabelOcrDraft {
  return {
    supplierName: "演示供应商",
    supplierLotCode: "DEMO-BAG-261115",
    profileName: "埃塞俄比亚 · 耶加雪菲演示批",
    originCountry: "埃塞俄比亚",
    region: "耶加雪菲",
    processMethod: "水洗",
    variety: "Heirloom",
    moisturePercent: 11.2,
    confidence: 0.42,
    rawText:
      "DEMO LABEL\nYirgacheffe Washed\nLot DEMO-BAG-261115\nMoisture 11.2%\n（演示数据，非真实 OCR）",
    source: "demo",
  };
}

function stripJsonFence(text: string): string {
  const trimmed = text.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)```$/i);
  return fenced?.[1]?.trim() ?? trimmed;
}

export function parseLabelOcrModelJson(
  text: string,
): Result<Omit<LabelOcrDraft, "source" | "rawText" | "confidence"> & {
  confidence?: number;
  rawText?: string;
}> {
  try {
    const parsed = JSON.parse(stripJsonFence(text)) as Record<string, unknown>;
    const numOrNull = (v: unknown) => {
      if (v == null || v === "") return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const strOrNull = (v: unknown) => {
      if (typeof v !== "string") return null;
      const t = v.trim();
      return t.length ? t : null;
    };
    return ok({
      supplierName: strOrNull(parsed.supplierName),
      supplierLotCode: strOrNull(parsed.supplierLotCode),
      profileName: strOrNull(parsed.profileName),
      originCountry: strOrNull(parsed.originCountry),
      region: strOrNull(parsed.region),
      processMethod: strOrNull(parsed.processMethod),
      variety: strOrNull(parsed.variety),
      moisturePercent: numOrNull(parsed.moisturePercent),
      confidence:
        typeof parsed.confidence === "number" ? parsed.confidence : undefined,
      rawText: strOrNull(parsed.rawText) ?? undefined,
    });
  } catch {
    return err("INVALID_INPUT", "模型返回无法解析为袋标 JSON");
  }
}

async function ocrWithGateway(input: {
  bytes: Uint8Array;
  mimeType: string;
}): Promise<Result<LabelOcrDraft>> {
  const cfg = getAiGatewayConfig();
  if (!cfg.configured || !cfg.baseUrl || !cfg.apiKey) {
    return err("INVALID_INPUT", "未配置 AI 网关");
  }

  const b64 = Buffer.from(input.bytes).toString("base64");
  const dataUrl = `data:${input.mimeType};base64,${b64}`;
  const endpoint = `${cfg.baseUrl.replace(/\/$/, "")}/chat/completions`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "你是咖啡生豆袋标识别助手。只输出 JSON，字段：supplierName, supplierLotCode, profileName, originCountry, region, processMethod, variety, moisturePercent, confidence(0-1), rawText。读不到的字段用 null。不要编造批次号。",
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "请识别这张生豆袋标/单据上的关键字段。",
            },
            {
              type: "image_url",
              image_url: { url: dataUrl },
            },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    return err(
      "INVALID_INPUT",
      `AI 网关调用失败（HTTP ${res.status}）`,
      { body: body.slice(0, 200) },
    );
  }

  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = json.choices?.[0]?.message?.content;
  if (!content) {
    return err("INVALID_INPUT", "AI 网关未返回识别内容");
  }

  const parsed = parseLabelOcrModelJson(content);
  if (!parsed.ok) return parsed;

  return ok({
    supplierName: parsed.value.supplierName,
    supplierLotCode: parsed.value.supplierLotCode,
    profileName: parsed.value.profileName,
    originCountry: parsed.value.originCountry,
    region: parsed.value.region,
    processMethod: parsed.value.processMethod,
    variety: parsed.value.variety,
    moisturePercent: parsed.value.moisturePercent,
    confidence: parsed.value.confidence ?? 0.5,
    rawText: parsed.value.rawText ?? content.slice(0, 500),
    source: "configured",
  });
}

/**
 * 袋标 OCR：已配置网关则调用；否则不假装识别成功。
 * preferDemo=true 时（开发默认）可返回标明 demo 的草稿。
 */
export async function ocrBagLabel(input: {
  bytes: Uint8Array;
  mimeType: string;
  fileName?: string;
  preferDemo?: boolean;
}): Promise<Result<LabelOcrDraft>> {
  const cfg = getAiGatewayConfig();
  if (cfg.configured) {
    return ocrWithGateway(input);
  }

  const wantDemo = input.preferDemo ?? allowDemoLabelOcr();
  if (wantDemo && !productionRequiresAuth()) {
    return ok(demoLabelOcrDraft(), [
      "未配置 AI_BASE_URL / AI_API_KEY：已返回演示袋标草稿，请逐项核对后再入库。",
    ]);
  }

  return err(
    "INVALID_INPUT",
    "袋标识别暂不可用，请手动填写入库信息。",
  );
}
