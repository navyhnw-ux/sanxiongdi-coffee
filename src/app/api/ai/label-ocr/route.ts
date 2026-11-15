export const runtime = "nodejs";

import { jsonError, jsonResult } from "@/lib/api";
import { ocrBagLabel } from "@/services/ai/label-ocr";

const MAX_BYTES = 4 * 1024 * 1024;
const ALLOWED = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  if (!form) {
    return jsonError("INVALID_INPUT", "请以 multipart 上传袋标图片");
  }

  const file = form.get("image");
  if (!(file instanceof File)) {
    return jsonError("INVALID_INPUT", "缺少 image 文件字段");
  }

  const mime = file.type || "application/octet-stream";
  if (!ALLOWED.has(mime)) {
    return jsonError(
      "INVALID_INPUT",
      "仅支持 JPEG / PNG / WebP / GIF 袋标图片",
    );
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return jsonError("INVALID_INPUT", "图片须大于 0 且不超过 4 MB");
  }

  const preferDemoRaw = form.get("preferDemo");
  const preferDemo =
    preferDemoRaw === "1" || preferDemoRaw === "true"
      ? true
      : preferDemoRaw === "0" || preferDemoRaw === "false"
        ? false
        : undefined;

  const buf = new Uint8Array(await file.arrayBuffer());
  const result = await ocrBagLabel({
    bytes: buf,
    mimeType: mime,
    fileName: file.name,
    preferDemo,
  });
  return jsonResult(result);
}
