import { GoodsReceiptForm } from "@/components/inventory/goods-receipt-form";
import { withStudioDb } from "@/db/runtime";
import {
  listGreenLotsWithBalances,
  listLocations,
} from "@/services/catalog-service";

export default async function NewReceiptPage() {
  return withStudioDb(async (db, ownerId) => {
    const lots = listGreenLotsWithBalances(db, ownerId);
    const locations = listLocations(db, ownerId);
    return <GoodsReceiptForm lots={lots} locations={locations} />;

  });
}
