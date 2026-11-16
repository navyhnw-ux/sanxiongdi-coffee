import { withStudioDb } from "@/db/runtime";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { StocktakeWorkspace } from "@/components/commerce/stocktake-form";
import {
  STOCKTAKE_STATUS_LABEL,
  stocktakeStatusTone,
} from "@/lib/order-labels";
import type { StocktakeStatus } from "@/domain/order";
import { ensureDemoCommerceCatalog } from "@/services/commerce-service";
import { listStocktakes } from "@/services/stocktake-service";

export const runtime = "nodejs";

export default async function StocktakesPage() {
  return withStudioDb(async (db, ownerId) => {
    ensureDemoCommerceCatalog(db, ownerId);
    const rows = listStocktakes(db, ownerId);
    const lots = (
      db
        .prepare(
          `SELECT id, lot_code, on_hand_bags FROM finished_lots
           WHERE owner_id = ? ORDER BY created_at DESC`,
        )
        .all(ownerId) as Array<{
        id: string;
        lot_code: string;
        on_hand_bags: number;
      }>
    ).map((l) => ({
      id: l.id,
      lotCode: l.lot_code,
      onHandBags: l.on_hand_bags,
    }));

    const reversibleDocs = (
      db
        .prepare(
          `SELECT id, document_type, idempotency_key FROM inventory_documents
           WHERE owner_id = ? AND status = 'posted' AND document_type != 'reversal'
           ORDER BY created_at DESC LIMIT 20`,
        )
        .all(ownerId) as Array<{
        id: string;
        document_type: string;
        idempotency_key: string;
      }>
    ).map((d) => ({
      id: d.id,
      label: `${d.document_type} · ${d.idempotency_key}`,
    }));

    const anyDemo = rows.some((s) => s.isDemo);

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="盘点"
          description="盘点生成调整流水；冲销生成反向流水。均不可直接改余额。"
        >
          {anyDemo ? <DemoBadge /> : null}
        </Toolbar>

        {rows.length === 0 ? (
          <EmptyState title="尚无盘点单" description="在下方创建盘点或冲销。" />
        ) : (
          <ul className="divide-y divide-border border border-border">
            {rows.map((s) => (
              <li
                key={s.id}
                className="flex flex-wrap items-center gap-2 px-3 py-3 text-sm"
              >
                <span className="font-medium tabular-nums text-foreground">
                  {s.code}
                </span>
                <StatusBadge
                  label={STOCKTAKE_STATUS_LABEL[s.status as StocktakeStatus]}
                  tone={stocktakeStatusTone(s.status as StocktakeStatus)}
                />
                {s.isDemo ? <DemoBadge /> : null}
              </li>
            ))}
          </ul>
        )}

        <StocktakeWorkspace lots={lots} reversibleDocs={reversibleDocs} />
      </div>
    );
  });
}
