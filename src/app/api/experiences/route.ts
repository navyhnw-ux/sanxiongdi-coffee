import { NextResponse } from "next/server";
import { withStudioDb } from "@/db/runtime";
import {
  archiveExperienceFromExperiment,
  listExperienceRecords,
} from "@/services/experience-service";

export const runtime = "nodejs";

export async function GET() {
  return withStudioDb(async (db, ownerId) => {
    return NextResponse.json({
      ok: true,
      value: listExperienceRecords(db, ownerId),
    });
  });
}

export async function POST(req: Request) {
  const body = (await req.json()) as {
    experimentId: string;
    title?: string;
    body?: string;
  };
  return withStudioDb(async (db, ownerId) => {
    const result = archiveExperienceFromExperiment(db, body, ownerId);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  });
}
