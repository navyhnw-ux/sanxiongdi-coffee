import { NextResponse } from "next/server";
import { getDb } from "@/db/client";
import { listBatchesForSuggestion } from "@/services/suggestion-service";

export const runtime = "nodejs";

export async function GET() {
  const batches = listBatchesForSuggestion(getDb());
  return NextResponse.json({ ok: true, value: batches });
}
