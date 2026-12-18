import { withStudioDb } from "@/db/runtime";
import { OrderListView } from "@/components/commerce/order-list-view";
import {
  listOrders,
} from "@/services/commerce-service";

export const runtime = "nodejs";

export default async function OrdersPage() {
  return withStudioDb(async (db, ownerId) => {
    const rows = listOrders(db, ownerId);
    return <OrderListView rows={rows} />;
  });
}
