import Link from "next/link";
import { withStudioDb } from "@/db/runtime";
import { NewOrderForm } from "@/components/commerce/new-order-form";
import { buttonVariants } from "@/components/ui/button";
import { Toolbar } from "@/components/ui/toolbar";
import {
  listCustomers,
} from "@/services/commerce-service";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

export default async function NewOrderPage() {
  return withStudioDb(async (db, ownerId) => {
    const customers = listCustomers(db, ownerId).filter((customer) => !customer.isDemo).map((c) => ({
      id: c.id,
      name: c.name,
    }));
    const skus = (
      db
        .prepare(
          `SELECT s.id, s.code, s.name FROM skus s JOIN products p ON p.id = s.product_id AND p.owner_id = s.owner_id
           WHERE s.owner_id = ? AND p.is_demo = 0 ORDER BY s.created_at DESC`,
        )
        .all(ownerId) as Array<{ id: string; code: string; name: string }>
    ).map((s) => ({ id: s.id, code: s.code, name: s.name }));

    return (
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
        <Toolbar
          title="新建订单"
          description="先存草稿；确认后才可预留。"
        >
          <Link
            href="/commerce/orders"
            className={cn(
              buttonVariants({ variant: "outline", size: "lg" }),
              "min-h-11",
            )}
          >
            订单列表
          </Link>
        </Toolbar>
        <NewOrderForm customers={customers} skus={skus} />
      </div>
    );
  });
}
