import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { StocktakeWorkspace } from "@/components/commerce/stocktake-form";
import { DEMO_LABEL } from "@/data/demo";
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

    return (
      <div className="flex flex-col gap-6">
        <div className="text-sm">
          <Link
            href="/commerce"
            className="text-muted-foreground hover:text-foreground"
          >
            ← 经营
          </Link>
        </div>
        <header>
          <h1 className="font-display text-3xl tracking-tight text-brand-ink">
            盘点与冲销
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            盘点生成调整流水；冲销生成反向流水。均不可直接改余额。
          </p>
        </header>

        <ul className="divide-y divide-border border-y border-border">
          {rows.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center gap-2 py-3 text-sm"
            >
              <span className="font-medium">{s.code}</span>
              <StatusBadge
                label={STOCKTAKE_STATUS_LABEL[s.status as StocktakeStatus]}
                tone={stocktakeStatusTone(s.status as StocktakeStatus)}
              />
              {s.isDemo ? (
                <Badge
                  variant="outline"
                  className="border-warning/40 bg-warning/15 text-warning-foreground"
                >
                  {DEMO_LABEL}
                </Badge>
              ) : null}
            </li>
          ))}
        </ul>

        <StocktakeWorkspace lots={lots} reversibleDocs={reversibleDocs} />
      </div>
    );

  });
}
