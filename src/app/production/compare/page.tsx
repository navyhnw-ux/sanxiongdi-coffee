import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { listRoastBatches } from "@/services/roast-service";
import { BatchComparePanel } from "@/components/cupping/batch-compare-panel";

export const runtime = "nodejs";

export default async function BatchComparePage() {
  return withStudioDb(async (db, ownerId) => {
    const batches = listRoastBatches(db, ownerId).map((b) => ({
      id: b.id,
      batchCode: b.batchCode,
      status: b.status,
    }));

    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link
            href="/production/cupping"
            className="text-muted-foreground hover:text-foreground"
          >
            ← 杯测
          </Link>
        </div>
        <header>
          <h1 className="font-display text-3xl tracking-tight text-brand-ink">
            批次比较
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            并排查看状态、投豆、熟豆质量与最近杯测合计（不做病因断言）。
          </p>
        </header>
        <BatchComparePanel batches={batches} />
      </div>
    );

  });
}
