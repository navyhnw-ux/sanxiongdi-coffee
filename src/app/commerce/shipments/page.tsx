import { withStudioDb } from "@/db/runtime";
import { ShipmentListView } from "@/components/commerce/shipment-list-view";
import { listShipments } from "@/services/commerce-service";

export const runtime = "nodejs";

export default async function ShipmentsPage() {
  return withStudioDb(async (db, ownerId) => {
    const rows = listShipments(db, ownerId);
    return <ShipmentListView rows={rows} />;
  });
}
