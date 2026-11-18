import { withStudioDb } from "@/db/runtime";
import { listRoastBatches } from "@/services/roast-service";
import { BatchComparePanel } from "@/components/cupping/batch-compare-panel";
import { Toolbar } from "@/components/ui/toolbar";
import { DemoBadge } from "@/components/ui/demo-badge";

export const runtime = "nodejs";

export default async function CuppingComparePage() {
  return withStudioDb(async (db, ownerId) => {
    const batches = listRoastBatches(db, ownerId).map((b) => ({
      id: b.id,
      batchCode: b.batchCode,
      status: b.status,
      isDemo: Boolean(
        (b as { isDemo?: boolean }).isDemo,
      ),
    }));
    const anyDemo = batches.some((b) => b.isDemo);

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="杯测指标比较"
          description="并排对照 2–6 个批次的计划投豆、熟豆质量与最近杯测合计；不展示配方参数。"
        >
          {anyDemo ? <DemoBadge /> : null}
        </Toolbar>
        <BatchComparePanel batches={batches} />
      </div>
    );
  });
}
