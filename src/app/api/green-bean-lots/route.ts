export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createGreenBeanLot,
  createLotBundle,
  listGreenLotsWithBalances,
} from "@/services/catalog-service";

export async function GET() {
  return jsonOk(listGreenLotsWithBalances(getDb()));
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  if (!body) return jsonError("INVALID_INPUT", "请求体无效");

  if (body.mode === "bundle") {
    return jsonResult(
      createLotBundle(getDb(), {
        supplierName: String(body.supplierName ?? ""),
        profileName: String(body.profileName ?? ""),
        originCountry: String(body.originCountry ?? ""),
        region: (body.region as string | null) ?? null,
        processMethod: (body.processMethod as string | null) ?? null,
        variety: (body.variety as string | null) ?? null,
        supplierLotCode: String(body.supplierLotCode ?? ""),
        moisturePercent:
          body.moisturePercent === null || body.moisturePercent === undefined
            ? null
            : Number(body.moisturePercent),
        moistureMethod: (body.moistureMethod as string | null) ?? null,
      }),
      201,
    );
  }

  if (!body.profileId || !body.supplierId || !body.supplierLotCode) {
    return jsonError(
      "INVALID_INPUT",
      "profileId、supplierId、supplierLotCode 必填",
    );
  }

  return jsonResult(
    createGreenBeanLot(getDb(), {
      profileId: String(body.profileId),
      supplierId: String(body.supplierId),
      supplierLotCode: String(body.supplierLotCode),
      receivedDate: (body.receivedDate as string | null) ?? null,
      moisturePercent:
        body.moisturePercent === null || body.moisturePercent === undefined
          ? null
          : Number(body.moisturePercent),
      moistureMethod: (body.moistureMethod as string | null) ?? null,
      notes: (body.notes as string | null) ?? null,
    }),
    201,
  );
}
