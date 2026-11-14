import Link from "next/link";
import { notFound } from "next/navigation";
import { getDb } from "@/db/client";
import { RoastBatchDetailView } from "@/components/roast/roast-batch-detail";
import { buttonVariants } from "@/components/ui/button";
import { getRoastBatchDetail } from "@/services/roast-service";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export default async function RoastDetailPage({ params }: Params) {
  const { id } = await params;
  const result = getRoastBatchDetail(getDb(), id);
  if (!result.ok) notFound();

  return (
    <div className="flex flex-col gap-2">
      <div className="px-4 pt-4 md:px-6">
        <Link
          href="/production/roasts"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }))}
        >
          ← 批次列表
        </Link>
      </div>
      <RoastBatchDetailView initial={result.value} />
    </div>
  );
}
