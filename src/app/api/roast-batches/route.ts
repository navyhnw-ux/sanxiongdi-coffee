export const runtime = "nodejs";

import { getDb } from "@/db/client";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createRoastBatchDraft,
  listRoastBatches,
} from "@/services/roast-service";

export async function GET() {
  return jsonOk(listRoastBatches(getDb()));
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    machineId?: string | null;
    operatorName?: string | null;
    plannedInputGrams?: number;
    targetNotes?: string | null;
    lines?: Array<{
      greenBeanLotId: string;
      locationId: string;
      plannedGrams: number;
    }>;
  } | null;

  if (
    body?.plannedInputGrams == null ||
    !body.lines?.length
  ) {
    return jsonError("INVALID_INPUT", "plannedInputGrams 与 lines 必填");
  }

  const result = createRoastBatchDraft(getDb(), {
    machineId: body.machineId,
    operatorName: body.operatorName,
    plannedInputGrams: body.plannedInputGrams,
    targetNotes: body.targetNotes,
    lines: body.lines,
  });
  return jsonResult(result, result.ok ? 201 : 400);
}
