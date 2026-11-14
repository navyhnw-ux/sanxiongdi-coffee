export const runtime = "nodejs";

import { getDb } from "@/db/client";
import type { QualityStatus } from "@/domain/types";
import { jsonError, jsonOk, jsonResult } from "@/lib/api";
import {
  createGoodsReceiptDraft,
  listDocuments,
  postInventoryDocument,
} from "@/services/inventory-service";

export async function GET() {
  const docs = listDocuments(getDb()).filter(
    (d) => d.documentType === "goods_receipt" || d.documentType === "reversal",
  );
  return jsonOk(docs);
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    action?: "draft" | "draft_and_post";
    idempotencyKey?: string;
    notes?: string | null;
    lines?: Array<{
      greenBeanLotId: string;
      locationId: string;
      quantityGrams: number;
      qualityStatus: QualityStatus;
      unitCostPerGramMinor?: number | null;
    }>;
  } | null;

  if (!body?.idempotencyKey || !body.lines?.length) {
    return jsonError("INVALID_INPUT", "idempotencyKey 与 lines 必填");
  }

  const draft = createGoodsReceiptDraft(getDb(), {
    idempotencyKey: body.idempotencyKey,
    notes: body.notes,
    lines: body.lines,
  });
  if (!draft.ok) return jsonResult(draft);
  if (body.action !== "draft_and_post") {
    return jsonResult(draft, 201);
  }

  const posted = postInventoryDocument(getDb(), {
    documentId: draft.value.document.id,
    idempotencyKey: body.idempotencyKey,
  });
  return jsonResult(posted, posted.ok ? 201 : 400);
}
