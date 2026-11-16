import { notFound } from "next/navigation";
import { withStudioDb } from "@/db/runtime";
import { generateBatchSuggestions } from "@/services/suggestion-service";
import { SuggestionReportView } from "@/components/suggestion/suggestion-report";

export const runtime = "nodejs";

type Params = { params: Promise<{ batchId: string }> };

export default async function SuggestionBatchPage({ params }: Params) {
  return withStudioDb(async (db, ownerId) => {
    const { batchId } = await params;
    const result = generateBatchSuggestions(db, batchId, ownerId, {
      persist: false,
    });
    if (!result.ok) notFound();

    return <SuggestionReportView initial={result.value} />;
  });
}
