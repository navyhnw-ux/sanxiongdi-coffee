export const runtime = "nodejs";

import { getDb } from "@/db/client";
import type { ColumnMapping } from "@/domain/generic-csv-parser";
import type { RoRConfig } from "@/domain/types";
import { jsonError, jsonResult } from "@/lib/api";
import { importCurveFile } from "@/services/curve-service";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as {
    filename?: string;
    text?: string;
    contentType?: string | null;
    isDemo?: boolean;
    mapping?: ColumnMapping | null;
    rorConfig?: RoRConfig;
  } | null;

  if (!body?.filename || !body.text) {
    return jsonError("INVALID_INPUT", "filename 与 text 必填");
  }

  return jsonResult(
    importCurveFile(getDb(), {
      roastBatchId: id,
      filename: body.filename,
      text: body.text,
      contentType: body.contentType,
      isDemo: body.isDemo,
      mapping: body.mapping,
      rorConfig: body.rorConfig,
    }),
    201,
  );
}
