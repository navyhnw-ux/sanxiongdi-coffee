import { NextResponse } from "next/server";
import { studioApi } from "@/db/runtime";
import { listBatchesForSuggestion } from "@/services/suggestion-service";

export const runtime = "nodejs";

export async function GET() {
  return studioApi(async (db, ownerId) => {
    const batches = listBatchesForSuggestion(db, ownerId);
    return NextResponse.json({ ok: true, value: batches });

  });
}
