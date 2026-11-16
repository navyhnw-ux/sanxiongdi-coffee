/** 读 AI 网关配置；密钥只来自环境变量，永不写入仓库。 */
export function getAiGatewayConfig(): {
  baseUrl: string | null;
  apiKey: string | null;
  model: string;
  configured: boolean;
} {
  const baseUrl = process.env.AI_BASE_URL?.trim() || null;
  const apiKey = process.env.AI_API_KEY?.trim() || null;
  const model =
    process.env.AI_VISION_MODEL?.trim() || "gpt-4o-mini";
  return {
    baseUrl,
    apiKey,
    model,
    configured: Boolean(baseUrl && apiKey),
  };
}

/** 无密钥时是否允许返回演示袋标草稿（默认开发环境开启） */
export function allowDemoLabelOcr(): boolean {
  const flag = process.env.AI_OCR_ALLOW_DEMO?.trim().toLowerCase();
  if (flag === "0" || flag === "false" || flag === "off") return false;
  if (flag === "1" || flag === "true" || flag === "on") return true;
  return process.env.NODE_ENV !== "production";
}
