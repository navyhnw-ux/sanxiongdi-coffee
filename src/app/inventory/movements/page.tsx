import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { MetricValue } from "@/components/ui/metric";
import { Toolbar } from "@/components/ui/toolbar";
import { withStudioDb } from "@/db/runtime";
import { listMovements } from "@/services/inventory-service";
import { formatTimeZh, formatWeightGrams } from "@/lib/format";
import { cn } from "@/lib/utils";

export default async function MovementsPage() {
  return withStudioDb(async (db, ownerId) => {
    const movements = listMovements(db, ownerId, 100);

    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 md:px-6">
        <Toolbar
          title="单据"
          description="库存流水只追加、不可改删；余额由流水在事务内投影。"
        >
          <Link
            href="/inventory"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}
          >
            返回生豆
          </Link>
        </Toolbar>

        {movements.length === 0 ? (
          <EmptyState
            title="尚无流水"
            description="完成一笔入库过账后会出现在这里。"
          />
        ) : (
          <ul className="divide-y divide-border border border-border">
            {movements.map((m) => (
              <li
                key={m.id}
                className="flex flex-col gap-1 px-3 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <p className="font-medium text-foreground">
                    {m.movementType}{" "}
                    <span className="text-text-tertiary">
                      {m.direction === "in" ? "+" : "−"}
                      <MetricValue size="sm" className="text-text-tertiary">
                        {formatWeightGrams(m.quantityGrams)}
                      </MetricValue>
                    </span>
                  </p>
                  <p className="text-xs text-text-tertiary">
                    质量 {m.qualityStatus} · 过账后在库{" "}
                    <MetricValue size="sm" className="text-text-tertiary">
                      {formatWeightGrams(m.balanceAfterOnHand)}
                    </MetricValue>
                  </p>
                </div>
                <time
                  className="text-xs tabular-nums text-text-tertiary"
                  dateTime={m.createdAt}
                >
                  {formatTimeZh(m.createdAt)}
                </time>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  });
}
