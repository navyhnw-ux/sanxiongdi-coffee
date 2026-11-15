import Link from "next/link";
import { notFound } from "next/navigation";
import { withStudioDb } from "@/db/runtime";
import { generateBatchSuggestions } from "@/services/suggestion-service";
import { SuggestionReportView } from "@/components/suggestion/suggestion-report";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

type Params = { params: Promise<{ batchId: string }> };

export default async function SuggestionBatchPage({ params }: Params) {
  return withStudioDb(async (db, ownerId) => {
    const { batchId } = await params;
    const result = generateBatchSuggestions(db, batchId, ownerId, {
      persist: false,
    });
    if (!result.ok) notFound();

    return (
      <div className="flex flex-col gap-3">
        <Link
          href="/production/suggestions"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-fit")}
        >
          ← 建议引擎
        </Link>
        <SuggestionReportView initial={result.value} />
      </div>
    );

  });
}
