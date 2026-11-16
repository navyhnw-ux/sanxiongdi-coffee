import { NextResponse } from "next/server";
import { studioApi, studioApiRead } from "@/db/runtime";
import { generateBatchSuggestions } from "@/services/suggestion-service";

export const runtime = "nodejs";

type Params = { params: Promise<{ batchId: string }> };

export async function GET(_req: Request, { params }: Params) {
  return studioApiRead(async (db, ownerId) => {
    const { batchId } = await params;
    const result = generateBatchSuggestions(db, batchId, ownerId);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: { code: result.error.code, message: result.error.message } },
        { status: result.error.code === "NOT_FOUND" ? 404 : 400 },
      );
    }
    return NextResponse.json({ ok: true, value: result.value });

  });
}

export async function POST(req: Request, { params }: Params) {
  return studioApi(async (db, ownerId) => {
    const { batchId } = await params;
    let persist = true;
    try {
      const body = (await req.json()) as { persist?: boolean };
      if (body.persist === false) persist = false;
    } catch {
      // empty body ok
    }
    const result = generateBatchSuggestions(db, batchId, ownerId, {
      persist,
    });
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: { code: result.error.code, message: result.error.message } },
        { status: result.error.code === "NOT_FOUND" ? 404 : 400 },
      );
    }
    return NextResponse.json({ ok: true, value: result.value });

  });
}
