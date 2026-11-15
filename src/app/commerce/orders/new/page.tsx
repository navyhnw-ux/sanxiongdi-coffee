import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { NewOrderForm } from "@/components/commerce/new-order-form";
import {
  ensureDemoCommerceCatalog,
  listCustomers,
} from "@/services/commerce-service";

export const runtime = "nodejs";

export default async function NewOrderPage() {
  return withStudioDb(async (db, ownerId) => {
    
    ensureDemoCommerceCatalog(db, ownerId);
    const customers = listCustomers(db).map((c) => ({
      id: c.id,
      name: c.name,
    }));
    const skus = (
      db
        .prepare(
          `SELECT id, code, name FROM skus WHERE owner_id = ? ORDER BY created_at DESC`,
        )
        .all(ownerId) as Array<{ id: string; code: string; name: string }>
    ).map((s) => ({ id: s.id, code: s.code, name: s.name }));

    return (
      <div className="flex flex-col gap-6">
        <div className="text-sm">
          <Link
            href="/commerce/orders"
            className="text-muted-foreground hover:text-foreground"
          >
            ← 订单列表
          </Link>
        </div>
        <header>
          <h1 className="font-display text-3xl tracking-tight text-brand-ink">
            新建订单
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            先存草稿；确认后才可预留。演示订单将标注。
          </p>
        </header>
        <NewOrderForm customers={customers} skus={skus} />
      </div>
    );

  });
}
