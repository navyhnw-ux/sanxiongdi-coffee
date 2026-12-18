import { withStudioDb } from "@/db/runtime";
import { listCustomers } from "@/services/commerce-service";
import { TabletCounterDesk } from "@/components/tablet/tablet-counter-desk";
import type { ReleasedLot } from "@/lib/tablet-counter";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function TabletCounterPage({
  searchParams,
}: {
  searchParams: Promise<{ sku?: string }>;
}) {
  const { sku } = await searchParams;
  return withStudioDb(async (db, ownerId) => {
    const customers = listCustomers(db, ownerId).filter((customer) => !customer.isDemo).map((customer) => ({
      id: customer.id,
      name: customer.name,
      isDemo: customer.isDemo,
    }));
    const lots = (
      db
        .prepare(
          `SELECT id, lot_code, sku_id, on_hand_bags, reserved_bags, is_demo
           FROM finished_lots
           WHERE owner_id = ? AND is_demo = 0 AND quality_status = 'released' AND on_hand_bags > reserved_bags
           ORDER BY created_at ASC`,
        )
        .all(ownerId) as Array<{
        id: string;
        lot_code: string;
        sku_id: string;
        on_hand_bags: number;
        reserved_bags: number;
        is_demo: number;
      }>
    ).map(
      (row): ReleasedLot => ({
        id: row.id,
        lotCode: row.lot_code,
        skuId: row.sku_id,
        availableBags: row.on_hand_bags - row.reserved_bags,
        isDemo: Boolean(row.is_demo),
      }),
    );
    return <TabletCounterDesk customers={customers} lots={lots} initialSkuId={sku} />;
  });
}
