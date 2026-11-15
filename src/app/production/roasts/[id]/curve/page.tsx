import Link from "next/link";
import { notFound } from "next/navigation";
import { withStudioDb } from "@/db/runtime";
import { CurveWorkspace } from "@/components/curve/curve-workspace";
import { buttonVariants } from "@/components/ui/button";
import { getLatestCurveRun } from "@/services/curve-service";
import { getRoastBatchDetail } from "@/services/roast-service";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export default async function RoastCurvePage({ params }: Params) {
  return withStudioDb(async (db, ownerId) => {
    const { id } = await params;
    const detail = getRoastBatchDetail(db, id, ownerId);
    if (!detail.ok) notFound();
    const run = getLatestCurveRun(db, id, ownerId);

    return (
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/production/roasts/${id}`}
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-fit")}
          >
            ← 批次详情
          </Link>
          <Link
            href="/production/roasts"
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-fit")}
          >
            批次列表
          </Link>
        </div>
        <CurveWorkspace batch={detail.value.batch} initialRun={run} />
      </div>
    );

  });
}
