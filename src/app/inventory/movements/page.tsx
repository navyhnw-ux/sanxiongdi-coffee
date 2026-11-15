import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { MetricValue } from "@/components/ui/metric";
import { withStudioDb } from "@/db/runtime";
import { listMovements } from "@/services/inventory-service";
import { formatTimeZh, formatWeightGrams } from "@/lib/format";
import { cn } from "@/lib/utils";

export default async function MovementsPage() {
  return withStudioDb(async (db, ownerId) => {
    const movements = listMovements(db, ownerId, 100);

    return (
      <div className="mx-auto flex max-w-3xl flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display text-3xl tracking-tight text-brand-ink">
              库存流水
            </h1>
            <p className="text-sm text-muted-foreground">
              只追加、不可改删；余额由流水在事务内投影。
            </p>
          </div>
          <Link
            href="/inventory"
            className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}
          >
            返回库存
          </Link>
        </div>

        {movements.length === 0 ? (
          <p className="border border-dashed border-border px-6 py-8 text-sm text-muted-foreground">
            尚无流水。完成一笔入库过账后会出现在这里。
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {movements.map((m) => (
              <li
                key={m.id}
                className="flex flex-col gap-1 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="space-y-1">
                  <p className="font-medium text-foreground">
                    {m.movementType}{" "}
                    <span className="text-muted-foreground">
                      {m.direction === "in" ? "+" : "−"}
                      <MetricValue size="sm" className="text-muted-foreground">
                        {formatWeightGrams(m.quantityGrams)}
                      </MetricValue>
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    质量 {m.qualityStatus} · 过账后在库{" "}
                    <MetricValue size="sm" className="text-muted-foreground">
                      {formatWeightGrams(m.balanceAfterOnHand)}
                    </MetricValue>
                  </p>
                </div>
                <time
                  className="text-xs text-muted-foreground tabular-nums"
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
