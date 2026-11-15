export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import type { ColumnMapping } from "@/domain/generic-csv-parser";
import type { RoRConfig } from "@/domain/types";
import { jsonError, jsonResult } from "@/lib/api";
import {
  importCropsterCurveFile,
  importCurveFile,
} from "@/services/curve-service";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  return studioApi(async (db, ownerId) => {
    const { id } = await params;
    const body = (await request.json().catch(() => null)) as {
      filename?: string;
      text?: string;
      /** Cropster 等二进制：base64 */
      base64?: string;
      contentType?: string | null;
      isDemo?: boolean;
      mapping?: ColumnMapping | null;
      rorConfig?: RoRConfig;
      format?: "artisan" | "cropster" | "auto";
    } | null;

    if (!body?.filename) {
      return jsonError("INVALID_INPUT", "filename 必填");
    }

    const format = body.format ?? "auto";
    const looksCropster =
      format === "cropster" ||
      /\.xls[x]?$/i.test(body.filename) ||
      (body.contentType ?? "").includes("excel") ||
      (body.contentType ?? "").includes("spreadsheet");

    if (looksCropster || body.base64) {
      if (!body.base64) {
        return jsonError(
          "INVALID_INPUT",
          "Cropster Excel 须以 base64 上传二进制内容（.xls/.xlsx）",
        );
      }
      const bytes = Uint8Array.from(Buffer.from(body.base64, "base64"));
      return jsonResult(
        importCropsterCurveFile(db, {
          roastBatchId: id,
          filename: body.filename,
          bytes,
          isDemo: body.isDemo,
          rorConfig: body.rorConfig,
        }, ownerId),
        201,
      );
    }

    if (!body.text) {
      return jsonError("INVALID_INPUT", "Artisan/CSV 导入时 text 必填");
    }

    return jsonResult(
      importCurveFile(db, {
        roastBatchId: id,
        filename: body.filename,
        text: body.text,
        contentType: body.contentType,
        isDemo: body.isDemo,
        mapping: body.mapping,
        rorConfig: body.rorConfig,
      }, ownerId),
      201,
    );

  });
}
