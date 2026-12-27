export const runtime = "nodejs";

import { studioLedgerWrite, studioApiRead } from "@/db/runtime";
import type { QualityStatus } from "@/domain/types";
import { jsonError, jsonOk } from "@/lib/api";
import {
  createGoodsReceiptDraft,
  listDocuments,
  postInventoryDocument,
} from "@/services/inventory-service";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    const docs = listDocuments(db, ownerId).filter(
      (d) => d.documentType === "goods_receipt" || d.documentType === "reversal",
    );
    return jsonOk(docs);

  });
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
  if (typeof body?.idempotencyKey !== "string" || !body.idempotencyKey || !Array.isArray(body.lines) || !body.lines.length) {
    return jsonError("INVALID_INPUT", "idempotencyKey 与 lines 必填");
  }
  const input = { idempotencyKey: body.idempotencyKey, notes: body.notes, lines: body.lines };
  return studioLedgerWrite("create_goods_receipt",
    () => ({ ...input, action: body.action ?? "draft" }),
    (db, ownerId) => {
      const draft = createGoodsReceiptDraft(db, input, ownerId);
      if (!draft.ok || body.action !== "draft_and_post") return draft;
      return postInventoryDocument(db, {
        documentId: draft.value.document.id,
        idempotencyKey: input.idempotencyKey,
      }, ownerId);
    }, 201);
}
