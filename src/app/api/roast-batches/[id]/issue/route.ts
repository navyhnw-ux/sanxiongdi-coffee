export const runtime = "nodejs";

import { studioApiRecipeRead, studioLedgerWrite } from "@/db/runtime";
import { err } from "@/domain/result";
import { multiLineIssueRefusal } from "@/domain/efficiency";
import { jsonError, jsonResult } from "@/lib/api";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { confirmRoastIssue, getRoastBatchDetail } from "@/services/roast-service";

type Params = { params: Promise<{ id: string }> };

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { idempotencyKey?: string } | null;
  if (typeof body?.idempotencyKey !== "string" || !body.idempotencyKey) {
    return jsonError("INVALID_INPUT", "idempotencyKey 必填");
  }
  const input = { batchId: id, idempotencyKey: body.idempotencyKey };
  const response = await studioLedgerWrite("issue_roast_batch", () => input, (db, ownerId) => {
    const existing = getRoastBatchDetail(db, id, ownerId);
    if (!existing.ok) return existing;
    const refusal = multiLineIssueRefusal(existing.value.inputs.length);
    if (refusal) return err("CONFLICT", refusal);
    return confirmRoastIssue(db, input, ownerId);
  });
  if (!response.ok || !isSupabaseConfigured()) return response;
  // Keep the existing Web/iPad RoastBatchDetail response contract. A fresh
  // read-only pull follows the committed RPC; never push a snapshot here.
  try {
    return await studioApiRecipeRead((db, ownerId) => jsonResult(getRoastBatchDetail(db, id, ownerId)));
  } catch {
    return jsonError("RPC_FAILED", "领料已提交，但暂时无法重新读取炉次；请刷新确认。", 503);
  }
}
