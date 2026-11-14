import { GoodsReceiptForm } from "@/components/inventory/goods-receipt-form";
import { getDb } from "@/db/client";
import {
  listGreenLotsWithBalances,
  listLocations,
} from "@/services/catalog-service";

export default function NewReceiptPage() {
  const lots = listGreenLotsWithBalances(getDb());
  const locations = listLocations(getDb());
  return <GoodsReceiptForm lots={lots} locations={locations} />;
}
