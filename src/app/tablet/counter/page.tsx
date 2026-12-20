import { verifiedActiveStudio } from "@/lib/studio-auth-v3";
import { isSupabaseConfigured } from "@/lib/supabase/env";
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
  if (isSupabaseConfigured()) {
    const context = await verifiedActiveStudio();
    if (!context.ok) return <p role="alert">请重新登录并选择工作室。</p>;
    const studio = context.active.studioId;
    const { data, error } = await context.supabase.rpc("counter_snapshot_v12", { p_studio_id: studio });
    if (error?.code === "42501") return <p role="status">当前岗位或套餐未开放门店结算，历史订单仍可查看。</p>;
    if (error || data?.studioId !== studio) return <p role="alert">销售数据暂不可用，请刷新重试。</p>;
    return <TabletCounterDesk key={studio} customers={data.customers} lots={data.lots} initialSkuId={sku}
      snapshot={{ studio, mappings: data.mappings, today: data.today }} />;
  }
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
