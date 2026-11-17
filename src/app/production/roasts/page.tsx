import { withStudioDb } from "@/db/runtime";
import { RoastBatchList } from "@/components/roast/roast-batch-list";
import { parseRoastListQuery } from "@/domain/efficiency";
import { loadRoastListRows } from "@/lib/load-efficiency";

export const runtime = "nodejs";

type Props = {
  searchParams: Promise<{
    q?: string;
    status?: string;
    machine?: string;
    lot?: string;
    recipe?: string;
    from?: string;
    to?: string;
    sort?: string;
    dir?: string;
  }>;
};

export default async function RoastsPage({ searchParams }: Props) {
  const params = await searchParams;
  const initialQuery = parseRoastListQuery({
    q: params.q,
    status: params.status,
    machine: params.machine,
    lot: params.lot,
    recipe: params.recipe,
    from: params.from,
    to: params.to,
    sort: params.sort,
    dir: params.dir,
  });
  return withStudioDb(async (db, ownerId) => {
    const loaded = loadRoastListRows(db, ownerId);
    return (
      <RoastBatchList
        key={JSON.stringify(initialQuery)}
        rows={loaded.rows}
        machines={loaded.machines}
        lots={loaded.lots}
        initialQuery={initialQuery}
      />
    );
  });
}
