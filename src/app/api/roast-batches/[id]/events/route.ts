export const runtime = "nodejs";

import { studioApi } from "@/db/runtime";
import type { RoastBatchEventType } from "@/domain/roast-batch";
import { jsonError, jsonResult } from "@/lib/api";
import { recordRoastEvent } from "@/services/roast-service";

type Params = { params: Promise<{ id: string }> };

const ALLOWED: RoastBatchEventType[] = [
  "charge",
  "tp",
  "yellow",
  "fcs",
  "fce",
  "drop",
];

export async function POST(request: Request, { params }: Params) {
  return studioApi(async (db, ownerId) => {
    const { id } = await params;
    const body = (await request.json().catch(() => null)) as {
      eventType?: RoastBatchEventType;
      occurredAt?: string;
      notes?: string | null;
    } | null;
    if (!body?.eventType || !ALLOWED.includes(body.eventType)) {
      return jsonError("INVALID_INPUT", "eventType 无效");
    }
    return jsonResult(
      recordRoastEvent(db, {
        batchId: id,
        eventType: body.eventType,
        occurredAt: body.occurredAt,
        notes: body.notes,
      }, ownerId),
    );

  });
}
