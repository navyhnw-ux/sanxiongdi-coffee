import { withStudioDb } from "@/db/runtime";
import { NewRoastWizard } from "@/components/roast/new-roast-wizard";
import { copySafeRoastDraft } from "@/domain/efficiency";
import { listGreenLotsWithBalances, listLocations } from "@/services/catalog-service";
import { getRoastBatchDetail, listMachines } from "@/services/roast-service";

export const runtime = "nodejs";

type Props = { searchParams: Promise<{ copy?: string }> };

export default async function NewRoastPage({ searchParams }: Props) {
  const params = await searchParams;
  return withStudioDb(async (db, ownerId) => {
    const lots = listGreenLotsWithBalances(db, ownerId);
    const locations = listLocations(db, ownerId);
    const machines = listMachines(db, ownerId);
    let prefill = null;
    let copyNote: string | null = null;
    if (params.copy) {
      const detail = getRoastBatchDetail(db, params.copy, ownerId);
      if (!detail.ok) {
        copyNote = "找不到要复制的批次，已打开空白计划。";
      } else {
        const safe = copySafeRoastDraft({
          batch: detail.value.batch,
          inputs: detail.value.inputs,
        });
        if (!safe.ok) {
          copyNote = safe.error.message;
        } else {
          prefill = safe.value;
          copyNote = `已从 ${detail.value.batch.batchCode} 复制计划用豆、机台、操作者和备注。未复制出豆量、事件、领料和库存流水。`;
        }
      }
    }
    return (
      <NewRoastWizard
        lots={lots}
        locations={locations}
        machines={machines}
        prefill={prefill}
        copyNote={copyNote}
      />
    );
  });
}
