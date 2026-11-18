import { withStudioDb } from "@/db/runtime";
import { DemoBadge } from "@/components/ui/demo-badge";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Toolbar } from "@/components/ui/toolbar";
import { ReturnWorkspace } from "@/components/commerce/return-actions";
import { RETURN_STATUS_LABEL, returnStatusTone } from "@/lib/order-labels";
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
    const anyDemo = rows.some((r) => r.isDemo);

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="退货"
          description="退货先待检；放行后才回可售。不自动恢复预留外的可售状态。"
        >
          {anyDemo ? <DemoBadge /> : null}
        </Toolbar>

        {rows.length === 0 ? (
          <EmptyState title="尚无退货" description="在下方登记退货待检。" />
        ) : (
          <ul className="divide-y divide-border border border-border">
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex min-h-14 flex-wrap items-center gap-2 px-3 py-3 text-sm"
              >
                <span className="font-medium tabular-nums text-foreground">
                  {r.code}
                </span>
                <StatusBadge
                  label={RETURN_STATUS_LABEL[r.status as ReturnStatus]}
                  tone={returnStatusTone(r.status as ReturnStatus)}
                />
                {r.isDemo ? <DemoBadge /> : null}
              </li>
            ))}
          </ul>
        )}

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
