import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { ensureDemoCommerceCatalog } from "@/services/commerce-service";

export const runtime = "nodejs";

export default async function CommercePage() {
  return withStudioDb(async (db, ownerId) => {
    ensureDemoCommerceCatalog(db, ownerId);

    const links = [
      { href: "/commerce/orders/new", label: "新建订单" },
      { href: "/commerce/orders", label: "订单列表" },
      { href: "/commerce/shipments", label: "出库单" },
      { href: "/commerce/returns", label: "退货待检" },
      { href: "/commerce/stocktakes", label: "盘点与冲销" },
      { href: "/commerce/trace", label: "全链路追溯" },
    ];

    return (
      <div className="flex flex-col gap-6">
        <header>
          <h1 className="font-display text-3xl tracking-tight text-brand-ink">
            经营
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            确认订单后才可预留；出库与预留分离；退货先待检；盘点走调整流水。
          </p>
        </header>
        <ul className="grid gap-2 sm:grid-cols-2">
          {links.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="flex min-h-11 items-center rounded-lg border border-border px-4 text-sm transition hover:bg-muted/40"
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Sprint 6：客户、订单、预留、部分出库、退货待检、盘点与冲销、追溯。
        </p>
      </div>
    );

  });
}
