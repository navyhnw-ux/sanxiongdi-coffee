export const runtime = "nodejs";

import { jsonError, jsonResult } from "@/lib/api";
import { previewCurveUpload } from "@/services/curve-service";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  await params;
  const body = (await request.json().catch(() => null)) as {
    text?: string;
  } | null;
  if (!body?.text?.trim()) {
    return jsonError("INVALID_INPUT", "text 必填");
  }
  return jsonResult(previewCurveUpload(body.text));
}
