import { getDb } from "@/db/client";
import { NewRoastWizard } from "@/components/roast/new-roast-wizard";
import { listGreenLotsWithBalances, listLocations } from "@/services/catalog-service";
import { listMachines } from "@/services/roast-service";

export const runtime = "nodejs";

export default function NewRoastPage() {
  const db = getDb();
  const lots = listGreenLotsWithBalances(db);
  const locations = listLocations(db);
  const machines = listMachines(db);
  return (
    <NewRoastWizard lots={lots} locations={locations} machines={machines} />
  );
}
