export const runtime = "nodejs";

import { studioApiRecipeRead, studioLedgerWrite } from "@/db/runtime";
import { jsonError, jsonResult } from "@/lib/api";
import { getRoastBatchDetail, returnRoastMaterial } from "@/services/roast-service";

import { isSupabaseConfigured } from "@/lib/supabase/env";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
    const { id } = await params;
    const body = (await request.json().catch(() => null)) as {
      inputLineId?: string;
      quantityGrams?: number;
      idempotencyKey?: string;
    } | null;
    if (
      !body?.inputLineId ||
      body.quantityGrams == null ||
      !body.idempotencyKey
    ) {
      return jsonError(
        "INVALID_INPUT",
        "inputLineId、quantityGrams、idempotencyKey 必填",
      );
    }
    const input = {
        batchId: id,
        inputLineId: body.inputLineId,
        quantityGrams: body.quantityGrams,
        idempotencyKey: body.idempotencyKey,
      };
    const response = await studioLedgerWrite("staff_production",()=>({...input,operation:"returnRoast"}),(db,ownerId)=>returnRoastMaterial(db,input,ownerId));
    if (!response.ok || !isSupabaseConfigured()) return response;
    return studioApiRecipeRead((db,ownerId)=>jsonResult(getRoastBatchDetail(db,id,ownerId)));

}
