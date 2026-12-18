import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { EmptyState } from "@/components/ui/empty-state";
import { Toolbar } from "@/components/ui/toolbar";
import { PackagingRunForm } from "@/components/recipe/packaging-run-form";
import { QUALITY_STATUS_LABEL } from "@/components/cupping/cupping-labels";
import { PRODUCTION_RUN_STATUS_LABEL, type ProductionRunStatus } from "@/lib/recipe-labels";
import { listFinishedLots, listPackagingBoms, listPackagingMaterials, listProductionRuns } from "@/services/production-service";
import type { QualityStatus } from "@/domain/types";
import { TabletGate } from "@/components/tablet/tablet-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export default async function TabletPackagingPage() {
  return withStudioDb(async (db, ownerId) => {
    const boms = listPackagingBoms(db, ownerId);
    const materials = listPackagingMaterials(db, ownerId);
    const finished = listFinishedLots(db, ownerId);
    const runs = listProductionRuns(db, ownerId, "packaging");
    const lots = (db.prepare(
      `SELECT id, lot_code, on_hand_grams FROM roasted_lots
       WHERE owner_id = ? AND on_hand_grams > 0 ORDER BY created_at DESC`,
    ).all(ownerId) as Array<{ id: string; lot_code: string; on_hand_grams: number }>).map((row) => ({
      id: row.id, lotCode: row.lot_code, onHandGrams: row.on_hand_grams,
    }));
    return (
      <TabletGate>
        <div className="tablet-ops-page">
          <Toolbar title="包装生产" description="选择包装规格与熟豆批次，执行后扣减散豆和包材并生成成品批次。" />
          <section className="tablet-ops-panel">
            <h2>执行包装</h2>
            <PackagingRunForm boms={boms} lots={lots} mode="tablet" />
          </section>
          <section className="tablet-ops-panel">
            <h2>包材库存</h2>
            {materials.length === 0 ? <EmptyState title="暂无包材记录" /> : (
              <ul className="tablet-ops-list">{materials.map((item) => (
                <li key={item.id}><span>{item.name}</span><strong>{item.onHandQty} {item.unit}</strong></li>
              ))}</ul>
            )}
          </section>
          <section className="tablet-ops-panel">
            <h2>已生成成品批次</h2>
            {finished.length === 0 ? <EmptyState title="尚无成品库存" description="执行包装后会在这里显示。" /> : (
              <ul className="tablet-ops-list">{finished.map((item) => (
                <li key={item.id}>
                  <span><Link
                    className="inline-flex min-h-11 items-center font-semibold underline"
                    href={`/tablet/packaging/${encodeURIComponent(item.id)}`}
                  >
                    {item.lotCode}
                  </Link><small>{item.skuName} · {QUALITY_STATUS_LABEL[item.qualityStatus as QualityStatus] ?? item.qualityStatus}</small></span>
                  <strong>{item.onHandBags} 袋</strong>
                </li>
              ))}</ul>
            )}
          </section>
          <section className="tablet-ops-panel">
            <h2>最近包装记录</h2>
            {runs.length === 0 ? <EmptyState title="暂无包装记录" /> : (
              <ul className="tablet-ops-list">{runs.slice(0, 12).map((run) => (
                <li key={run.id}>
                  <span><strong>{run.title}</strong><small>{run.code} · {PRODUCTION_RUN_STATUS_LABEL[run.status as ProductionRunStatus] ?? run.status}</small></span>
                  <strong>{run.actualGoodBags ?? 0} 袋</strong>
                </li>
              ))}</ul>
            )}
          </section>
        </div>
      </TabletGate>
    );
  });
}
