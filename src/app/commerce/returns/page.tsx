import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { ReturnWorkspace } from "@/components/commerce/return-actions";
import { DEMO_LABEL } from "@/data/demo";
import {
  RETURN_STATUS_LABEL,
  returnStatusTone,
} from "@/lib/order-labels";
import type { ReturnStatus } from "@/domain/order";
import {
  ensureDemoCommerceCatalog,
  listReturns,
} from "@/services/commerce-service";

export const runtime = "nodejs";

export default async function ReturnsPage() {
  return withStudioDb(async (db, ownerId) => {
    
    ensureDemoCommerceCatalog(db, ownerId);
    const rows = listReturns(db, ownerId);
    const lots = (
      db
        .prepare(
          `SELECT id, lot_code FROM finished_lots WHERE owner_id = ? ORDER BY created_at DESC`,
        )
        .all(ownerId) as Array<{ id: string; lot_code: string }>
    ).map((l) => ({ id: l.id, lotCode: l.lot_code }));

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
            退货待检
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            退货先待检；放行后才回可售。不自动恢复预留外的可售状态。
          </p>
        </header>

        <ul className="divide-y divide-border border-y border-border">
          {rows.map((r) => (
            <li
              key={r.id}
              className="flex flex-wrap items-center gap-2 py-3 text-sm"
            >
              <span className="font-medium">{r.code}</span>
              <StatusBadge
                label={RETURN_STATUS_LABEL[r.status as ReturnStatus]}
                tone={returnStatusTone(r.status as ReturnStatus)}
              />
              {r.isDemo ? (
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

        <ReturnWorkspace
          lots={lots}
          pending={rows
            .filter((r) => r.status === "pending_qc")
            .map((r) => ({ id: r.id, status: r.status }))}
        />
      </div>
    );

  });
}
