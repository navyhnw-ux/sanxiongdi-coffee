import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { Toolbar } from "@/components/ui/toolbar";
import { ensureDemoCommerceCatalog } from "@/services/commerce-service";

export const runtime = "nodejs";

export default async function CommercePage() {
  return withStudioDb(async (db, ownerId) => {
    ensureDemoCommerceCatalog(db, ownerId);

    const links = [
      { href: "/commerce/orders/new", label: "新建订单" },
      { href: "/commerce/orders", label: "订单" },
      { href: "/commerce/preorders", label: "预烘焙豆单与进度" },
      { href: "/commerce/shipments", label: "发货" },
      { href: "/commerce/returns", label: "退货" },
      { href: "/commerce/stocktakes", label: "盘点" },
      { href: "/commerce/trace", label: "熟豆 / 追溯" },
    ];

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="经营"
          description="确认订单后才可预留；出库与预留分离；退货先待检；盘点走调整流水。"
        />

        <ul className="divide-y divide-border border border-border">
          {links.map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="flex min-h-11 items-center px-3 py-3 text-sm text-foreground transition hover:bg-bg-subtle"
              >
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  });
}
