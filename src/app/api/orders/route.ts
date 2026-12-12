import { studioApi, studioApiRead, studioLedgerWrite } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createOrderDraft,
  ensureDemoCommerceCatalog,
  listOrders,
} from "@/services/commerce-service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  if (new URL(req.url).searchParams.get("ensureDemo") !== "1") {
    return studioApiRead((db, ownerId) => jsonOk(listOrders(db, ownerId)));
  }
  return studioApi((db, ownerId) => {
    ensureDemoCommerceCatalog(db, ownerId);
    return jsonOk(listOrders(db, ownerId));
  });
}

export async function POST(req: Request) {
  const key = req.headers.get("idempotency-key");
  if (key !== null && !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    return jsonError("INVALID_INPUT", "建单请求编号格式不正确");
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body.customerId !== "string" || !body.customerId.trim() ||
      !Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100 ||
      body.items.some((line: unknown) => !validLine(line)) ||
      (body.deliveryDate != null && typeof body.deliveryDate !== "string") ||
      (body.notes != null && typeof body.notes !== "string") ||
      (body.isDemo !== undefined && typeof body.isDemo !== "boolean")) {
    return jsonError("INVALID_INPUT", "客户与订单行必填，数量和价格必须有效");
  }
  const input = {
    customerId: body.customerId,
    deliveryDate: body.deliveryDate ?? null,
    notes: body.notes ?? null,
    items: body.items.map(({ skuId, quantityBags, unitPriceMinor }: DraftLine) =>
      ({ skuId, quantityBags, unitPriceMinor: unitPriceMinor ?? 0 })),
    isDemo: body.isDemo ?? false,
  };
  if (key !== null) {
    return studioLedgerWrite(
      "create_order_draft",
      () => ({ ...input, idempotencyKey: key }),
      (db, ownerId) => createOrderDraft(db, { ...input, idempotencyKey: key }, ownerId),
      201,
    );
  }
  return studioApi((db, ownerId) => jsonResult(createOrderDraft(db, input, ownerId), 201));
}

type DraftLine = { skuId: string; quantityBags: number; unitPriceMinor?: number };

function validLine(line: unknown): line is DraftLine {
  if (!line || typeof line !== "object") return false;
  const { skuId, quantityBags, unitPriceMinor = 0 } = line as Partial<DraftLine>;
  return typeof skuId === "string" && Boolean(skuId.trim()) &&
    typeof quantityBags === "number" && Number.isInteger(quantityBags) && quantityBags > 0 && quantityBags <= 999999999 &&
    typeof unitPriceMinor === "number" && Number.isInteger(unitPriceMinor) && unitPriceMinor >= 0 && unitPriceMinor <= 999999999;
}
