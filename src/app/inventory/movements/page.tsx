import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Toolbar } from "@/components/ui/toolbar";
import { withStudioDb } from "@/db/runtime";
import { listMovements } from "@/services/inventory-service";
import { formatTimeZh, formatWeightGrams } from "@/lib/format";
import { movementTypeLabel } from "@/lib/movement-labels";
import { cn } from "@/lib/utils";

export default async function MovementsPage() {
  return withStudioDb(async (db, ownerId) => {
    const movements = listMovements(db, ownerId, 100);

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="单据 / 流水"
          description="库存流水只追加、不可改删；余额由流水在事务内投影"
        >
          <Link
            href="/inventory"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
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
          <>
            <div className="hidden overflow-x-auto border border-border lg:block">
              <table className="w-full min-w-[36rem] border-collapse text-sm">
                <thead className="border-b border-border text-left text-xs text-text-tertiary">
                  <tr>
                    <th className="px-3 py-2.5 font-medium">类型</th>
                    <th className="px-3 py-2.5 font-medium text-right">数量</th>
                    <th className="px-3 py-2.5 font-medium">质量</th>
                    <th className="px-3 py-2.5 font-medium text-right">
                      过账后在库
                    </th>
                    <th className="px-3 py-2.5 font-medium">时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {movements.map((m) => (
                    <tr key={m.id} className="hover:bg-bg-subtle/50">
                      <td className="px-3 py-2.5 font-medium">
                        {movementTypeLabel(m.movementType)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {m.direction === "in" ? "+" : "−"}
                        {formatWeightGrams(m.quantityGrams)}
                      </td>
                      <td className="px-3 py-2.5 text-text-secondary">
                        {m.qualityStatus}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums">
                        {formatWeightGrams(m.balanceAfterOnHand)}
                      </td>
                      <td className="px-3 py-2.5 text-xs tabular-nums text-text-tertiary">
                        {formatTimeZh(m.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-border border border-border lg:hidden">
              {movements.map((m) => (
                <li
                  key={m.id}
                  className="flex min-h-14 flex-col justify-center gap-1 px-3 py-3 text-sm"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {movementTypeLabel(m.movementType)}
                    </span>
                    <span className="tabular-nums">
                      {m.direction === "in" ? "+" : "−"}
                      {formatWeightGrams(m.quantityGrams)}
                    </span>
                  </div>
                  <p className="text-xs text-text-tertiary">
                    质量 {m.qualityStatus} · 过账后在库{" "}
                    <span className="tabular-nums">
                      {formatWeightGrams(m.balanceAfterOnHand)}
                    </span>
                  </p>
                  <time
                    className="text-xs tabular-nums text-text-tertiary"
                    dateTime={m.createdAt}
                  >
                    {formatTimeZh(m.createdAt)}
                  </time>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  });
}
