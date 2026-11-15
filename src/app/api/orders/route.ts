import { studioApi } from "@/db/runtime";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createOrderDraft,
  ensureDemoCommerceCatalog,
  listOrders,
} from "@/services/commerce-service";

export const runtime = "nodejs";

export async function GET(req: Request) {
  return studioApi(async (db, ownerId) => {
    if (new URL(req.url).searchParams.get("ensureDemo") === "1") {
      ensureDemoCommerceCatalog(db, ownerId);
    }
    return jsonOk(listOrders(db, ownerId));
  });
}

export async function POST(req: Request) {
  return studioApi(async (db, ownerId) => {
    const body = (await req.json()) as {
      customerId?: string;
      deliveryDate?: string | null;
      notes?: string | null;
      items?: Array<{
        skuId: string;
        quantityBags: number;
        unitPriceMinor?: number;
      }>;
      isDemo?: boolean;
    };
    if (!body.customerId || !body.items?.length) {
      return jsonError("INVALID_INPUT", "客户与订单行必填");
    }
    return jsonResult(
      createOrderDraft(db, {
        customerId: body.customerId,
        deliveryDate: body.deliveryDate,
        notes: body.notes,
        items: body.items,
        isDemo: body.isDemo,
      }, ownerId),
      201,
    );

  });
}
