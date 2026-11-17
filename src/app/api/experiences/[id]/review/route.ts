import { NextResponse } from "next/server";
import { withStudioDb } from "@/db/runtime";
import {
  reviewExperiencePromotion,
  submitExperienceForReview,
} from "@/services/experience-service";

export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  const body = (await req.json()) as {
    action: "submit" | "approve" | "reject";
    reviewerId?: string;
    /** owner | manager；本地默认 owner（单租户） */
    reviewerRole?: "owner" | "manager" | "roaster" | "viewer";
    reviewNotes?: string | null;
  };

  return withStudioDb(async (db, ownerId) => {
    if (body.action === "submit") {
      const result = submitExperienceForReview(db, id, ownerId);
      return NextResponse.json(result, { status: result.ok ? 200 : 400 });
    }
    if (!body.reviewerId?.trim()) {
      return NextResponse.json(
        { ok: false, error: { code: "INVALID_INPUT", message: "缺少审核人" } },
        { status: 400 },
      );
    }
    const result = reviewExperiencePromotion(
      db,
      {
        experienceId: id,
        reviewerId: body.reviewerId.trim(),
        reviewerRole: body.reviewerRole ?? "owner",
        approve: body.action === "approve",
        reviewNotes: body.reviewNotes,
      },
      ownerId,
    );
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  });
}
