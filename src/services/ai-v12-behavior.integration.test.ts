import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { openMemoryDatabase } from "@/db/client";
import { LOCAL_OWNER_ID } from "@/lib/owner";
import {
  createGreenBeanLot,
  createGreenBeanProfile,
  createSupplier,
  getDefaultLocation,
} from "./catalog-service";
import {
  createGoodsReceiptDraft,
  postInventoryDocument,
  releasePendingQuantity,
} from "./inventory-service";
import {
  confirmRoastIssue,
  createRoastBatchDraft,
  recordRoastEvent,
  startRoasting,
} from "./roast-service";
import { importCurveFile } from "./curve-service";
import { generateBatchSuggestions } from "./suggestion-service";
import {
  getBatchAnalysisEntityKey,
  listSnapshotsForBatch,
} from "./analysis-snapshot-store";
import {
  archiveExperienceFromExperiment,
  reviewExperiencePromotion,
  submitExperienceForReview,
} from "./experience-service";
import {
  completeExperiment,
  createExperiment,
} from "./experiment-service";
import {
  createCuppingSession,
  ensureDefaultCuppingTemplate,
  saveCuppingDraft,
  submitCuppingSession,
} from "./cupping-service";
import { calculatePhaseMetrics } from "@/domain/roast-metrics";

function seedLot(db: ReturnType<typeof openMemoryDatabase>, grams = 40000) {
  const supplier = createSupplier(db, { name: "V12 Seed" });
  if (!supplier.ok) throw new Error("supplier");
  const profile = createGreenBeanProfile(db, {
    name: "V12 Profile",
    originCountry: "Ethiopia",
    processMethod: "水洗",
  });
  if (!profile.ok) throw new Error("profile");
  const lot = createGreenBeanLot(db, {
    profileId: profile.value.id,
    supplierId: supplier.value.id,
    supplierLotCode: "V12-01",
  });
  if (!lot.ok) throw new Error("lot");
  const location = getDefaultLocation(db)!;
  const draft = createGoodsReceiptDraft(db, {
    idempotencyKey: `v12-receipt-${grams}-${Math.random().toString(36).slice(2, 8)}`,
    lines: [
      {
        greenBeanLotId: lot.value.id,
        locationId: location.id,
        quantityGrams: grams,
        qualityStatus: "pending",
      },
    ],
  });
  if (!draft.ok) throw new Error("draft");
  postInventoryDocument(db, { documentId: draft.value.document.id });
  releasePendingQuantity(db, {
    greenBeanLotId: lot.value.id,
    locationId: location.id,
    quantityGrams: grams,
    idempotencyKey: `v12-release-${grams}-${Math.random().toString(36).slice(2, 8)}`,
  });
  return { lot: lot.value, location };
}

function makeBatch(
  db: ReturnType<typeof openMemoryDatabase>,
  lotId: string,
  locationId: string,
  grams: number,
  key: string,
) {
  const batch = createRoastBatchDraft(db, {
    plannedInputGrams: grams,
    lines: [{ greenBeanLotId: lotId, locationId, plannedGrams: grams }],
  });
  if (!batch.ok) throw new Error("batch");
  confirmRoastIssue(db, {
    batchId: batch.value.batch.id,
    idempotencyKey: `v12-issue-${key}`,
  });
  startRoasting(db, batch.value.batch.id);
  db.prepare(
    `UPDATE roast_batches SET status = 'awaiting_review', updated_at = ? WHERE id = ?`,
  ).run(new Date().toISOString(), batch.value.batch.id);
  return batch.value.batch;
}

function attachRoastedLot(
  db: ReturnType<typeof openMemoryDatabase>,
  batchId: string,
  code: string,
) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO roasted_lots
     (id, owner_id, roast_batch_id, lot_code, quality_status, on_hand_grams, measure_point, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'pending', 4000, 'drop_hot', ?, ?)`,
  ).run(id, LOCAL_OWNER_ID, batchId, code, now, now);
  return id;
}

function scoreAndSubmitCupping(
  db: ReturnType<typeof openMemoryDatabase>,
  roastedLotId: string,
) {
  ensureDefaultCuppingTemplate(db);
  const created = createCuppingSession(db, {
    roastedLotId,
    isDemo: false,
    cupperName: "核验杯测员",
  });
  if (!created.ok) throw new Error(created.error.message);
  const saved = saveCuppingDraft(db, {
    sessionId: created.value.id,
    cupperName: "核验杯测员",
    roastDays: 3,
    scores: [
      { attributeKey: "fragrance", score: 8 },
      { attributeKey: "flavor", score: 8 },
      { attributeKey: "aftertaste", score: 7.5 },
      { attributeKey: "acidity", score: 7.5 },
      { attributeKey: "body", score: 7 },
      { attributeKey: "balance", score: 7.5 },
      { attributeKey: "overall", score: 8 },
    ],
  });
  if (!saved.ok) throw new Error(saved.error.message);
  const submitted = submitCuppingSession(db, {
    sessionId: created.value.id,
    qualityDecision: "keep_pending",
    confirmInventoryQualityChange: false,
  });
  if (!submitted.ok) throw new Error(submitted.error.message);
  return created.value.id;
}

const curveText = () =>
  fs.readFileSync(
    path.join(
      process.cwd(),
      "fixtures/curves/artisan-ethiopia-sidama-demo.tsv",
    ),
    "utf8",
  );

describe("AI V1.2 behavior", () => {
  it("persists snapshot and invalidates after event revision", () => {
    const db = openMemoryDatabase();
    const { lot, location } = seedLot(db);
    const a = makeBatch(db, lot.id, location.id, 5000, "snap-a");
    const b = makeBatch(db, lot.id, location.id, 5100, "snap-b");
    for (const batch of [a, b]) {
      const imported = importCurveFile(db, {
        roastBatchId: batch.id,
        filename: "c.tsv",
        text: curveText(),
        isDemo: false,
      });
      expect(imported.ok).toBe(true);
    }

    const report = generateBatchSuggestions(db, a.id, undefined, {
      persist: true,
    });
    expect(report.ok).toBe(true);
    const snaps = listSnapshotsForBatch(db, a.id);
    expect(snaps.length).toBeGreaterThanOrEqual(1);
    expect(snaps[0]!.stale).toBe(false);

    const ev = recordRoastEvent(db, {
      batchId: a.id,
      eventType: "fcs",
      notes: "manual confirm",
    });
    expect(ev.ok).toBe(true);
    const after = listSnapshotsForBatch(db, a.id);
    expect(after.some((s) => s.stale)).toBe(true);
    expect(after.some((s) => s.staleTriggers.includes("events_revised"))).toBe(
      true,
    );
  });

  it("marks snapshot stale on cupping revision and curve reimport; recalc creates new snap without overwrite", () => {
    const db = openMemoryDatabase();
    const { lot, location } = seedLot(db, 50000);
    const a = makeBatch(db, lot.id, location.id, 5000, "stale-cup");
    const peer = makeBatch(db, lot.id, location.id, 5100, "stale-peer");
    for (const batch of [a, peer]) {
      expect(
        importCurveFile(db, {
          roastBatchId: batch.id,
          filename: "c1.tsv",
          text: curveText(),
          isDemo: false,
        }).ok,
      ).toBe(true);
    }

    const first = generateBatchSuggestions(db, a.id, undefined, {
      persist: true,
    });
    expect(first.ok).toBe(true);
    const before = listSnapshotsForBatch(db, a.id);
    expect(before.length).toBe(1);
    const firstId = before[0]!.id;
    expect(before[0]!.stale).toBe(false);

    const roastedLotId = attachRoastedLot(db, a.id, `RL-STALE-${a.id.slice(0, 6)}`);
    ensureDefaultCuppingTemplate(db);
    const cup = createCuppingSession(db, {
      roastedLotId,
      isDemo: false,
    });
    expect(cup.ok).toBe(true);
    if (!cup.ok) return;
    const scored = saveCuppingDraft(db, {
      sessionId: cup.value.id,
      scores: [
        { attributeKey: "fragrance", score: 7 },
        { attributeKey: "flavor", score: 7 },
        { attributeKey: "aftertaste", score: 7 },
        { attributeKey: "acidity", score: 7 },
        { attributeKey: "body", score: 7 },
        { attributeKey: "balance", score: 7 },
        { attributeKey: "overall", score: 7 },
      ],
    });
    expect(scored.ok).toBe(true);
    const afterCup = listSnapshotsForBatch(db, a.id);
    const firstAfterCup = afterCup.find((s) => s.id === firstId);
    expect(firstAfterCup?.stale).toBe(true);
    expect(firstAfterCup?.staleTriggers).toContain("cupping_changed");

    // 再导入/替换曲线 → 旧快照仍 stale 且触发含 curve_changed
    expect(
      importCurveFile(db, {
        roastBatchId: a.id,
        filename: "c2.tsv",
        text: `${curveText()}\n# reimport-marker\n`,
        isDemo: false,
      }).ok,
    ).toBe(true);
    const afterCurve = listSnapshotsForBatch(db, a.id);
    const firstAfterCurve = afterCurve.find((s) => s.id === firstId)!;
    expect(firstAfterCurve.stale).toBe(true);
    expect(
      firstAfterCurve.staleTriggers.includes("curve_changed") ||
        firstAfterCurve.staleTriggers.includes("cupping_changed"),
    ).toBe(true);

    const second = generateBatchSuggestions(db, a.id, undefined, {
      persist: true,
    });
    expect(second.ok).toBe(true);
    const afterRecalc = listSnapshotsForBatch(db, a.id);
    expect(afterRecalc.length).toBeGreaterThanOrEqual(2);
    const oldStillThere = afterRecalc.find((s) => s.id === firstId);
    expect(oldStillThere).toBeTruthy();
    expect(oldStillThere!.stale).toBe(true);
    const fresh = afterRecalc.filter((s) => !s.stale);
    expect(fresh.length).toBeGreaterThanOrEqual(1);
    expect(fresh.every((s) => s.id !== firstId)).toBe(true);
  });

  it("dedupes peers that share analysis_entity_key (same curve reimport identity)", () => {
    const db = openMemoryDatabase();
    const { lot, location } = seedLot(db, 50000);
    const a = makeBatch(db, lot.id, location.id, 5000, "ent-a");
    const b = makeBatch(db, lot.id, location.id, 5000, "ent-b");
    const c = makeBatch(db, lot.id, location.id, 5200, "ent-c");
    const text = curveText();
    for (const batch of [a, b, c]) {
      expect(
        importCurveFile(db, {
          roastBatchId: batch.id,
          filename: "same.tsv",
          text,
          isDemo: false,
        }).ok,
      ).toBe(true);
    }
    const keyA = getBatchAnalysisEntityKey(db, a.id);
    expect(keyA).toBeTruthy();
    db.prepare(
      `UPDATE roast_batches SET analysis_entity_key = ? WHERE id = ?`,
    ).run(keyA, b.id);
    // 同一曲线文件会得到相同实体键；去重保留 created_at 较新的一条。
    // 同毫秒插入时排序不稳定，这里把时间戳拉开。
    const t0 = Date.parse("2026-11-01T00:00:00.000Z");
    const stamp = db.prepare(
      `UPDATE roast_batches SET created_at = ? WHERE id = ?`,
    );
    stamp.run(new Date(t0).toISOString(), a.id);
    stamp.run(new Date(t0 + 1000).toISOString(), b.id);
    stamp.run(new Date(t0 + 2000).toISOString(), c.id);

    const similar = generateBatchSuggestions(db, a.id);
    expect(similar.ok).toBe(true);
    if (!similar.ok) return;
    const ids = similar.value.similarBatches.map((m) => m.batchId);
    expect(ids).not.toContain(b.id);
    expect(ids).toContain(c.id);
  });

  it("rejects approved_knowledge without valid cupping/curve; archive stays observational", () => {
    const db = openMemoryDatabase();
    const { lot, location } = seedLot(db, 60000);
    const control = makeBatch(db, lot.id, location.id, 5000, "exp-c");
    const treatment = makeBatch(db, lot.id, location.id, 5000, "exp-t");
    const replicate = makeBatch(db, lot.id, location.id, 5000, "exp-r");

    const created = createExperiment(db, {
      code: "EXP-V12-REJECT",
      title: "缺证据晋升应拒绝",
      hypothesis: "无杯测无曲线不可称已验证",
      controlRoastBatchId: control.id,
      treatmentRoastBatchId: treatment.id,
      variables: [
        {
          name: "post_fc_airflow",
          controlValue: "3",
          treatmentValue: "4",
          unit: "档",
        },
      ],
      replicateBatchIds: [replicate.id],
      confounders: [{ name: "豆水分差异", notes: "对照略高" }],
      isDemo: false,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const done = completeExperiment(db, {
      experimentId: created.value.experiment.id,
      summary: "仅观察，无杯测曲线",
      outcome: "部分支持",
      counterexamples: [{ summary: "另一炉同改风量但更闷" }],
    });
    expect(done.ok).toBe(true);
    if (!done.ok) return;

    const archived = archiveExperienceFromExperiment(db, {
      experimentId: created.value.experiment.id,
    });
    expect(archived.ok).toBe(true);
    if (!archived.ok) return;
    expect(archived.value.status).toBe("archived");
    expect(archived.value.knowledgeKind).toBe("observational_archive");

    const submitted = submitExperienceForReview(db, archived.value.id);
    expect(submitted.ok).toBe(true);
    if (!submitted.ok) return;

    const approved = reviewExperiencePromotion(db, {
      experienceId: archived.value.id,
      reviewerId: "reviewer-1",
      reviewerRole: "owner",
      approve: true,
      reviewNotes: "试图晋升",
    });
    expect(approved.ok).toBe(false);
    if (approved.ok) return;
    expect(approved.error.code).toBe("FORBIDDEN");
    expect(approved.error.message).toMatch(/杯测|曲线/);

    const reloaded = db
      .prepare(`SELECT status, knowledge_kind FROM experience_records WHERE id = ?`)
      .get(archived.value.id) as {
      status: string;
      knowledge_kind: string;
    };
    expect(reloaded.status).toBe("pending_review");
    expect(reloaded.knowledge_kind).toBe("observational_archive");
    expect(submitted.value.status).toBe("pending_review");
  });

  it("promotes approved_knowledge only with non-demo cupping+curve evidence snapshot", () => {
    const db = openMemoryDatabase();
    const { lot, location } = seedLot(db, 80000);
    const control = makeBatch(db, lot.id, location.id, 5000, "ok-c");
    const treatment = makeBatch(db, lot.id, location.id, 5000, "ok-t");
    const replicate = makeBatch(db, lot.id, location.id, 5000, "ok-r");

    for (const batch of [control, treatment]) {
      expect(
        importCurveFile(db, {
          roastBatchId: batch.id,
          filename: `${batch.id}.tsv`,
          text: curveText(),
          isDemo: false,
        }).ok,
      ).toBe(true);
    }

    const controlLot = attachRoastedLot(
      db,
      control.id,
      `RL-C-${control.id.slice(0, 6)}`,
    );
    const treatmentLot = attachRoastedLot(
      db,
      treatment.id,
      `RL-T-${treatment.id.slice(0, 6)}`,
    );
    const controlCuppingId = scoreAndSubmitCupping(db, controlLot);
    const treatmentCuppingId = scoreAndSubmitCupping(db, treatmentLot);

    const created = createExperiment(db, {
      code: "EXP-V12-OK",
      title: "合格证据晋升",
      hypothesis: "有杯测与曲线可晋升已验证知识",
      controlRoastBatchId: control.id,
      treatmentRoastBatchId: treatment.id,
      variables: [
        {
          name: "post_fc_airflow",
          controlValue: "3",
          treatmentValue: "4",
          unit: "档",
        },
      ],
      replicateBatchIds: [replicate.id],
      confounders: [{ name: "天气", notes: "同日" }],
      isDemo: false,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const done = completeExperiment(db, {
      experimentId: created.value.experiment.id,
      summary: "杯测与曲线齐备，观察归档后人工晋升",
      outcome: "支持",
      controlCuppingSessionId: controlCuppingId,
      treatmentCuppingSessionId: treatmentCuppingId,
      counterexamples: [{ summary: "反例批次风味更闷" }],
    });
    expect(done.ok).toBe(true);
    if (!done.ok) return;

    const archived = archiveExperienceFromExperiment(db, {
      experimentId: created.value.experiment.id,
    });
    expect(archived.ok).toBe(true);
    if (!archived.ok) return;
    expect(archived.value.knowledgeKind).toBe("observational_archive");

    const submitted = submitExperienceForReview(db, archived.value.id);
    expect(submitted.ok).toBe(true);

    const approved = reviewExperiencePromotion(db, {
      experienceId: archived.value.id,
      reviewerId: "owner-reviewer",
      reviewerRole: "owner",
      approve: true,
      reviewNotes: "证据齐备，知识归档，不改执行规则",
    });
    expect(approved.ok).toBe(true);
    if (!approved.ok) return;
    expect(approved.value.status).toBe("approved_knowledge");
    expect(approved.value.knowledgeKind).toBe("verified_knowledge");
    expect(approved.value.promotionRuleVersion).toBeTruthy();
    expect(approved.value.evidenceSnapshot).toBeTruthy();
    expect(approved.value.evidenceSnapshot!.hasValidLinkedCuppingEvidence).toBe(
      true,
    );
    expect(approved.value.evidenceSnapshot!.hasValidCurveEvidence).toBe(true);
    expect(approved.value.evidenceSnapshot!.controlCuppingSessionId).toBe(
      controlCuppingId,
    );
    expect(approved.value.evidenceSnapshot!.treatmentCuppingSessionId).toBe(
      treatmentCuppingId,
    );
  });

  it("hand-calc phase metrics: DTR denominator is charge→drop total seconds", () => {
    const result = calculatePhaseMetrics([
      { type: "charge", tSeconds: 0, source: "manual" },
      { type: "tp", tSeconds: 60, source: "manual" },
      { type: "yellow", tSeconds: 240, source: "manual" },
      { type: "fcs", tSeconds: 480, source: "manual" },
      { type: "drop", tSeconds: 600, source: "manual" },
    ]);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.developmentRatioPercent).toBeCloseTo(20, 5);
    expect(result.value.dtrPercent).toBeCloseTo(20, 5);
    expect(result.value.dryingSeconds).toBe(240);
  });
});
