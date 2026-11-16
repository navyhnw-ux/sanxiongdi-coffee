import type { DatabaseSync } from "node:sqlite";
import {
  summarizeFinishedReconciliation,
  type ReconciliationLineInput,
  type ReconciliationSummary,
} from "@/domain/finished-reconciliation";
import { LOCAL_OWNER_ID } from "@/lib/owner";

type LotRow = {
  id: string;
  lot_code: string;
  sku_code: string | null;
  on_hand_bags: number;
  production_run_id: string | null;
};

export function buildFinishedReconciliation(
  db: DatabaseSync,
  ownerId = LOCAL_OWNER_ID,
): ReconciliationSummary {
  const lots = db
    .prepare(
      `SELECT fl.id, fl.lot_code, fl.on_hand_bags, fl.production_run_id,
              s.code AS sku_code
       FROM finished_lots fl
       LEFT JOIN skus s ON s.id = fl.sku_id
       WHERE fl.owner_id = ?
       ORDER BY fl.created_at DESC`,
    )
    .all(ownerId) as LotRow[];

  const inputs: ReconciliationLineInput[] = lots.map((lot) => {
    let inputGrams = 0;
    let outputBags = Number(lot.on_hand_bags);
    let lossGrams = 0;

    if (lot.production_run_id) {
      const run = db
        .prepare(
          `SELECT target_input_grams, actual_good_bags, loss_grams, target_bags
           FROM production_runs WHERE id = ? AND owner_id = ?`,
        )
        .get(lot.production_run_id, ownerId) as
        | {
            target_input_grams: number | null;
            actual_good_bags: number | null;
            loss_grams: number | null;
            target_bags: number | null;
          }
        | undefined;
      if (run) {
        inputGrams = Number(run.target_input_grams ?? 0);
        outputBags = Number(
          run.actual_good_bags ?? run.target_bags ?? lot.on_hand_bags,
        );
        lossGrams = Number(run.loss_grams ?? 0);
      }
      const inputSum = db
        .prepare(
          `SELECT COALESCE(SUM(quantity_grams), 0) AS g
           FROM production_inputs WHERE production_run_id = ?`,
        )
        .get(lot.production_run_id) as { g: number };
      if (Number(inputSum.g) > 0) inputGrams = Number(inputSum.g);
    }

    const shipped = db
      .prepare(
        `SELECT COALESCE(SUM(quantity_bags), 0) AS bags
         FROM finished_lot_movements
         WHERE finished_lot_id = ? AND owner_id = ?
           AND direction = 'out' AND movement_type = 'shipment'`,
      )
      .get(lot.id, ownerId) as { bags: number };

    const returned = db
      .prepare(
        `SELECT COALESCE(SUM(quantity_bags), 0) AS bags
         FROM finished_lot_movements
         WHERE finished_lot_id = ? AND owner_id = ?
           AND direction = 'in'
           AND movement_type IN ('sales_return','return_qc','return')`,
      )
      .get(lot.id, ownerId) as { bags: number };

    return {
      finishedLotId: lot.id,
      lotCode: lot.lot_code,
      skuCode: lot.sku_code,
      inputGrams,
      outputBags,
      lossGrams,
      onHandBags: Number(lot.on_hand_bags),
      shippedBags: Number(shipped.bags),
      returnedBags: Number(returned.bags),
    };
  });

  return summarizeFinishedReconciliation(inputs);
}
