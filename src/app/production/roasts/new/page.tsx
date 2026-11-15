import { withStudioDb } from "@/db/runtime";
import { NewRoastWizard } from "@/components/roast/new-roast-wizard";
import { listGreenLotsWithBalances, listLocations } from "@/services/catalog-service";
import { listMachines } from "@/services/roast-service";

export const runtime = "nodejs";

export default async function NewRoastPage() {
  return withStudioDb(async (db, ownerId) => {
    
    const lots = listGreenLotsWithBalances(db, ownerId);
    const locations = listLocations(db, ownerId);
    const machines = listMachines(db);
    return (
      <NewRoastWizard lots={lots} locations={locations} machines={machines} />
    );

  });
}
