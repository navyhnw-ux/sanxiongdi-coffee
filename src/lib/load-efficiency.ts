import type { DatabaseSync } from "node:sqlite";
import type { RoastListRow, WorkbenchModel } from "@/domain/efficiency";
import { buildWorkbenchModel, describeLoss } from "@/domain/efficiency";
import type { RoastBatchStatus } from "@/domain/roast-batch";
import type { PhaseMetrics, RoastEvent, RoastSample, RoRPoint } from "@/domain/types";
import { listGreenLotsWithBalances } from "@/services/catalog-service";
import { listOrders, listShipments } from "@/services/commerce-service";
import { getLatestCurveRun } from "@/services/curve-service";
import { listDocuments, listMovements } from "@/services/inventory-service";
import {
  getRoastBatchDetail,
  listRoastBatches,
} from "@/services/roast-service";

export type CurveReplay = {
  samples: RoastSample[];
  rorPoints: RoRPoint[];
  events: RoastEvent[];
  phase: PhaseMetrics | null;
  isDemo: boolean;
};

export type RoastListMachine = { id: string; name: string };
export type RoastListLot = { id: string; label: string };

function machineNames(db: DatabaseSync, ownerId: string) {
  const rows =
    (db
      .prepare(`SELECT id, name FROM roaster_machines WHERE owner_id = ?`)
      .all(ownerId) as Array<{ id: string; name: string }> | undefined) ?? [];
  return new Map(rows.map((row) => [row.id, row.name]));
}

/** 只读杯测列表。不调用会写入默认模板的 listCuppingSessions。 */
function readCuppingRows(db: DatabaseSync, ownerId: string) {
  return (
    (db
      .prepare(
        `SELECT s.id, s.status, s.is_demo, s.created_at, rb.batch_code
         FROM cupping_sessions s
         JOIN roast_batches rb ON rb.id = s.roast_batch_id
         WHERE s.owner_id = ?
         ORDER BY s.created_at DESC`,
      )
      .all(ownerId) as Array<{
        id: string;
        status: string;
        is_demo: number;
        created_at: string;
        batch_code: string;
      }> | undefined) ?? []
  );
}

export function loadRoastListRows(
  db: DatabaseSync,
  ownerId: string,
): { rows: RoastListRow[]; machines: RoastListMachine[]; lots: RoastListLot[] } {
  const batches = listRoastBatches(db, ownerId);
  const lots = listGreenLotsWithBalances(db, ownerId);
  const lotLabel = new Map(
    lots.map((lot) => [
      lot.id,
      `${lot.profileName} · ${lot.supplierLotCode}`,
    ]),
  );
  const machines = machineNames(db, ownerId);
  const rows: RoastListRow[] = [];

  for (const batch of batches) {
    const detail = getRoastBatchDetail(db, batch.id, ownerId);
    const inputs = detail.ok ? detail.value.inputs : [];
    const labels = inputs.map(
      (input) => lotLabel.get(input.greenBeanLotId) ?? "未命名生豆",
    );
    const loss = describeLoss({
      actualInputGrams: batch.actualInputGrams,
      dropOutputGrams: batch.dropOutputGrams,
      outputMeasurePoint: batch.outputMeasurePoint,
    });
    const missing =
      detail.ok && batch.status === "awaiting_review"
        ? detail.value.completeness.missing
        : [];
    rows.push({
      id: batch.id,
      batchCode: batch.batchCode,
      status: batch.status,
      machineId: batch.machineId,
      machineName: batch.machineId
        ? (machines.get(batch.machineId) ?? "未登记机台")
        : "未指定机台",
      operatorName: batch.operatorName?.trim() || "—",
      greenSummary: labels.length ? labels.join("、") : "未选生豆",
      greenLotIds: inputs.map((input) => input.greenBeanLotId),
      recipeLabel: "未绑定",
      recipeBound: false,
      plannedInputGrams: batch.plannedInputGrams,
      actualInputGrams: batch.actualInputGrams,
      dropOutputGrams: batch.dropOutputGrams,
      lossPercent: loss.available ? loss.percent : null,
      lossNote: loss.available ? loss.note : loss.reason,
      attention: missing,
      createdAt: batch.createdAt,
      targetNotes: batch.targetNotes ?? "",
    });
  }

  return {
    rows,
    machines: [...machines.entries()].map(([id, name]) => ({ id, name })),
    lots: lots.map((lot) => ({
      id: lot.id,
      label: lotLabel.get(lot.id) ?? lot.supplierLotCode,
    })),
  };
}

export function loadCurveReplay(
  db: DatabaseSync,
  batchId: string,
  ownerId: string,
): CurveReplay | null {
  const run = getLatestCurveRun(db, batchId, ownerId);
  if (!run) return null;
  const file = db
    .prepare(
      `SELECT is_demo FROM roast_files WHERE id = ? AND owner_id = ?`,
    )
    .get(run.roastFileId, ownerId) as { is_demo: number } | undefined;
  return {
    samples: run.samples,
    rorPoints: run.rorPoints,
    events: run.importedEvents,
    phase: run.phaseMetrics,
    isDemo: Boolean(file?.is_demo),
  };
}

export function loadWorkbench(
  db: DatabaseSync,
  ownerId: string,
  offline: boolean,
): WorkbenchModel {
  const roasts = listRoastBatches(db, ownerId);
  const lots = listGreenLotsWithBalances(db, ownerId);
  const documents = listDocuments(db, ownerId);
  const orders = listOrders(db, ownerId);
  const shipments = listShipments(db, ownerId);
  const movements = listMovements(db, ownerId, 20);
  const cuppings = readCuppingRows(db, ownerId);

  return buildWorkbenchModel({
    now: new Date(),
    offline,
    roasts: roasts.map((batch) => {
      let missing: string[] = [];
      if (batch.status === "awaiting_review") {
        const detail = getRoastBatchDetail(db, batch.id, ownerId);
        if (detail.ok) missing = detail.value.completeness.missing;
      }
      return {
        id: batch.id,
        batchCode: batch.batchCode,
        status: batch.status as RoastBatchStatus,
        createdAt: batch.createdAt,
        updatedAt: batch.updatedAt,
        missing,
      };
    }),
    cuppings: cuppings.map((row) => ({
      id: row.id,
      status: row.status as "draft" | "scored" | "submitted",
      roastBatchCode: row.batch_code,
      createdAt: row.created_at,
      isDemo: Boolean(row.is_demo),
    })),
    documents: documents.map((doc) => ({
      id: doc.id,
      documentType: doc.documentType,
      status: doc.status,
      createdAt: doc.createdAt,
      notes: doc.notes,
    })),
    orders: orders.map((order) => ({
      id: order.id,
      code: order.code,
      status: order.status,
      customerName: order.customerName,
      createdAt: order.createdAt,
      isDemo: order.isDemo,
    })),
    shipments: shipments.map((shipment) => ({
      id: shipment.id,
      code: shipment.code,
      status: shipment.status,
      orderCode: shipment.orderCode,
      isDemo: shipment.isDemo,
    })),
    movements: movements.map((movement) => ({
      id: movement.id,
      movementType: movement.movementType,
      quantityGrams: movement.quantityGrams,
      createdAt: movement.createdAt,
      direction: movement.direction,
    })),
    lots: lots.map((lot) => ({
      id: lot.id,
      name: `${lot.profileName} · ${lot.supplierLotCode}`,
      onHandGrams: lot.balances.reduce((sum, balance) => sum + balance.onHandGrams, 0),
      quarantinedQty: lot.balances.reduce(
        (sum, balance) => sum + balance.quarantinedQty,
        0,
      ),
    })),
  });
}
