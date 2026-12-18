import { notFound } from "next/navigation";
import { DemoBadge } from "@/components/ui/demo-badge";
import { GreenLotListView } from "@/components/inventory/green-lot-list";
import { OrderListView } from "@/components/commerce/order-list-view";
import { RoastBatchList } from "@/components/roast/roast-batch-list";
import { defaultRoastListQuery, type RoastListRow } from "@/domain/efficiency";
import type { RoastBatch } from "@/domain/catalog";
import {
  UI_FIXTURE_BANNER,
  UI_FIXTURE_GREEN_LOTS,
  UI_FIXTURE_ORDERS,
  UI_FIXTURE_ROAST_BATCHES,
} from "@/data/ui-list-fixtures";

/** 夹具批次 → V2 批次列表行（仅预览，不读库） */
function fixtureRoastRow(batch: RoastBatch): RoastListRow {
  const loss =
    batch.actualInputGrams && batch.dropOutputGrams != null
      ? ((batch.actualInputGrams - batch.dropOutputGrams) / batch.actualInputGrams) * 100
      : null;
  return {
    id: batch.id,
    batchCode: batch.batchCode,
    status: batch.status,
    machineId: batch.machineId,
    machineName: "夹具机台",
    operatorName: batch.operatorName ?? "—",
    greenSummary: "夹具生豆",
    greenLotIds: [],
    recipeLabel: "—",
    recipeBound: false,
    plannedInputGrams: batch.plannedInputGrams,
    actualInputGrams: batch.actualInputGrams,
    dropOutputGrams: batch.dropOutputGrams,
    lossPercent: loss,
    lossNote: batch.lossReason,
    attention: [],
    createdAt: batch.createdAt,
    targetNotes: batch.targetNotes ?? "",
  };
}

/**
 * 隔离 UI 核验页：仅渲染夹具数据，不写入云库，不进主导航。
 */
export default function UiPreviewListsPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-10">
      <header className="border border-border bg-status-warn-bg/60 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <DemoBadge />
          <p className="text-sm font-medium text-foreground">{UI_FIXTURE_BANNER}</p>
        </div>
        <p className="mt-1 text-xs text-text-secondary">
          路径 /ui-preview/lists · 用于有数据表格与手机列表视觉核验
        </p>
      </header>

      <section className="flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold text-foreground">
          夹具 · 生豆库存
        </h2>
        <GreenLotListView lots={UI_FIXTURE_GREEN_LOTS} linkToDetail={false} />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold text-foreground">
          夹具 · 烘焙批次
        </h2>
        <RoastBatchList
          rows={UI_FIXTURE_ROAST_BATCHES.map(fixtureRoastRow)}
          machines={[]}
          lots={[]}
          initialQuery={defaultRoastListQuery()}
        />
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-[15px] font-semibold text-foreground">
          夹具 · 订单
        </h2>
        <OrderListView rows={UI_FIXTURE_ORDERS} linkToDetail={false} />
      </section>
    </div>
  );
}
