import { NextResponse } from "next/server";
import { studioApi, studioApiRead } from "@/db/runtime";
import { listBatchesForSuggestion } from "@/services/suggestion-service";

export const runtime = "nodejs";

export async function GET() {
  return studioApiRead(async (db, ownerId) => {
    const batches = listBatchesForSuggestion(db, ownerId);
    return NextResponse.json({ ok: true, value: batches });

  });
}
