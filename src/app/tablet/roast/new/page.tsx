import { NewRoastWizard } from "@/components/roast/new-roast-wizard";
import { withStudioDb } from "@/db/runtime";
import { listGreenLotsWithBalances, listLocations } from "@/services/catalog-service";
import { listMachines } from "@/services/roast-service";

export const runtime = "nodejs";

export default async function TabletNewRoastPage() {
  return withStudioDb(async (db, ownerId) => (
    <NewRoastWizard
      lots={listGreenLotsWithBalances(db, ownerId)}
      locations={listLocations(db, ownerId)}
      machines={listMachines(db, ownerId)}
      prefill={null}
      copyNote={null}
      returnPathBase="/tablet/roast"
    />
  ));
}
