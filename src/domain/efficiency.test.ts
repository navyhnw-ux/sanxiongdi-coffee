import { describe, expect, it } from "vitest";
import type { RoastEvent } from "./types";
import {
  buildWorkbenchModel,
  copySafeRoastDraft,
  describeDevelopment,
  describeLoss,
  filterAndSortRoastRows,
  parseColumnPrefs,
  parseLocalRoastDraft,
  parseRoastListQuery,
  multiLineIssueRefusal,
  planRoastLines,
  roastRowsToCsv,
  serializeColumnPrefs,
  serializeLocalRoastDraft,
  shanghaiDateKey,
  type RoastListRow,
} from "./efficiency";

function row(partial: Partial<RoastListRow> & Pick<RoastListRow, "id" | "batchCode">): RoastListRow {
  return {
    status: "draft",
    machineId: "m1",
    machineName: "1号机",
    operatorName: "甲",
    greenSummary: "西达摩",
    greenLotIds: ["lot-1"],
    recipeLabel: "未绑定",
    recipeBound: false,
    plannedInputGrams: 5000,
    actualInputGrams: null,
    dropOutputGrams: null,
    lossPercent: null,
    lossNote: null,
    attention: [],
    createdAt: "2026-11-18T02:00:00.000Z",
    targetNotes: "",
    ...partial,
  };
}

describe("shanghaiDateKey", () => {
  it("uses Asia/Shanghai calendar", () => {
    expect(shanghaiDateKey("2026-11-17T16:30:00.000Z")).toBe("2026-11-18");
  });
});

describe("roast list query", () => {
  const rows = [
    row({ id: "a", batchCode: "RB-A", status: "roasting", operatorName: "林" }),
    row({
      id: "b",
      batchCode: "RB-B",
      status: "awaiting_review",
      attention: ["下豆重量"],
      greenLotIds: ["lot-2"],
      greenSummary: "耶加",
      createdAt: "2026-11-10T02:00:00.000Z",
      lossPercent: 14.2,
      dropOutputGrams: 4300,
    }),
    row({
      id: "c",
      batchCode: "RB-C",
      status: "completed",
      machineId: "m2",
      createdAt: "2026-11-18T01:00:00.000Z",
    }),
  ];

  it("filters by keyword, status, lot and date, then sorts by loss", () => {
    const query = parseRoastListQuery({
      status: "awaiting_review",
      lot: "lot-2",
      from: "2026-11-01",
      to: "2026-11-30",
      sort: "loss",
      dir: "desc",
      q: "耶加",
    });
    const result = filterAndSortRoastRows(rows, query);
    expect(result.map((item) => item.id)).toEqual(["b"]);
  });

  it("incomplete includes awaiting review and rows with attention", () => {
    const query = parseRoastListQuery({ status: "incomplete" });
    expect(filterAndSortRoastRows(rows, query).map((item) => item.id)).toEqual(["b"]);
  });

  it("ignores unknown status instead of inventing a filter", () => {
    const query = parseRoastListQuery({ status: "magic" });
    expect(query.status).toBe("all");
    expect(filterAndSortRoastRows(rows, query)).toHaveLength(3);
  });

  it("bound recipe filter is empty because batches are unbound", () => {
    const query = parseRoastListQuery({ recipe: "bound" });
    expect(filterAndSortRoastRows(rows, query)).toHaveLength(0);
  });
});

describe("column prefs", () => {
  it("keeps batch code visible and falls back on broken json", () => {
    const parsed = parseColumnPrefs(JSON.stringify({ batchCode: false, loss: false }));
    expect(parsed.batchCode).toBe(true);
    expect(parsed.loss).toBe(false);
    expect(parseColumnPrefs("{").batchCode).toBe(true);
    const again = parseColumnPrefs(serializeColumnPrefs(parsed));
    expect(again.loss).toBe(false);
  });
});

describe("copy and csv do not carry inventory facts", () => {
  it("copies plan lines only", () => {
    const safe = copySafeRoastDraft({
      batch: {
        machineId: "m1",
        operatorName: "甲",
        targetNotes: "浅烘",
      },
      inputs: [
        {
          greenBeanLotId: "lot-1",
          locationId: "loc-1",
          plannedGrams: 4000,
        },
      ],
    });
    expect(safe.ok).toBe(true);
    if (!safe.ok) return;
    expect(safe.value).not.toHaveProperty("issuedGrams");
    expect(safe.value).not.toHaveProperty("dropOutputGrams");
    expect(JSON.stringify(safe.value.lines)).not.toContain("issued");
    expect(safe.value.omitted).toContain("events");
    expect(safe.value.omitted).toContain("issueDocumentId");
    expect(safe.value.lines).toEqual([
      { greenBeanLotId: "lot-1", locationId: "loc-1", plannedGrams: 4000 },
    ]);
  });

  it("csv header states it is not a movement export", () => {
    const csv = roastRowsToCsv(
      [row({ id: "a", batchCode: "RB-1", dropOutputGrams: 100 })],
      parseColumnPrefs(null),
    );
    expect(csv.startsWith("烘焙批次导出")).toBe(true);
    expect(csv).not.toContain("issueDocument");
  });
});

describe("planRoastLines", () => {
  const stock = [
    {
      greenBeanLotId: "lot-1",
      locationId: "loc-1",
      onHandGrams: 10000,
      releasedQty: 8000,
      reservedQty: 1000,
    },
  ];

  it("refuses planned grams above available released stock", () => {
    const result = planRoastLines(
      [{ greenBeanLotId: "lot-1", locationId: "loc-1", plannedGrams: 7001 }],
      stock,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe("INSUFFICIENT_STOCK");
  });

  it("accepts a plan inside available quantity and sums lines", () => {
    const result = planRoastLines(
      [
        { greenBeanLotId: "lot-1", locationId: "loc-1", plannedGrams: 7000 },
      ],
      stock,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.plannedInputGrams).toBe(7000);
    expect(result.value.availability[0]?.availableGrams).toBe(7000);
    expect(result.value.availability[0]?.reservedQty).toBe(1000);
  });

  it("rejects duplicate lot and location", () => {
    const result = planRoastLines(
      [
        { greenBeanLotId: "lot-1", locationId: "loc-1", plannedGrams: 1000 },
        { greenBeanLotId: "lot-1", locationId: "loc-1", plannedGrams: 1000 },
      ],
      stock,
    );
    expect(result.ok).toBe(false);
  });
});

describe("multi-line issue guard", () => {
  it("blocks more than one line and leaves a single line to the existing transaction", () => {
    expect(multiLineIssueRefusal(2)).toContain("不会回滚");
    expect(multiLineIssueRefusal(1)).toBeNull();
  });
});

describe("local draft", () => {
  it("round-trips plan fields and rejects smuggled inventory facts", () => {
    const draft = parseLocalRoastDraft({
      version: 1,
      savedAt: "2026-11-18T00:00:00.000Z",
      operatorName: "甲",
      machineId: "m1",
      targetNotes: "",
      lines: [{ greenBeanLotId: "lot-1", locationId: "loc-1", plannedGrams: 1000 }],
    });
    expect(draft?.lines[0]?.plannedGrams).toBe(1000);
    expect(parseLocalRoastDraft(JSON.parse(serializeLocalRoastDraft(draft!)))).toEqual(
      draft,
    );
    expect(
      parseLocalRoastDraft({
        version: 1,
        savedAt: "2026-11-18T00:00:00.000Z",
        lines: [{ greenBeanLotId: "lot-1", locationId: "loc-1", plannedGrams: 1000 }],
        issuedGrams: 1000,
      }),
    ).toBeNull();
  });
});

describe("metrics", () => {
  it("uses the existing loss function and refuses development without a curve", () => {
    const loss = describeLoss({
      actualInputGrams: 5000,
      dropOutputGrams: 4300,
      outputMeasurePoint: "drop_hot",
    });
    expect(loss.available).toBe(true);
    if (loss.available) expect(loss.percent).toBeCloseTo(14, 5);
    const dev = describeDevelopment({ curveEvents: null, curvePhase: null });
    expect(dev.available).toBe(false);
  });

  it("computes development only from curve events", () => {
    const events: RoastEvent[] = [
      { type: "charge", tSeconds: 0, source: "imported" },
      { type: "yellow", tSeconds: 180, source: "imported" },
      { type: "fcs", tSeconds: 420, source: "imported" },
      { type: "drop", tSeconds: 540, source: "imported" },
    ];
    const dev = describeDevelopment({ curveEvents: events, curvePhase: null });
    expect(dev.available).toBe(true);
    if (dev.available) expect(dev.percent).toBeCloseTo((120 / 540) * 100, 5);
  });
});

describe("workbench", () => {
  it("returns an honest empty ledger and does not count demo rows", () => {
    const empty = buildWorkbenchModel({
      now: new Date("2026-11-18T02:00:00.000Z"),
      offline: true,
      roasts: [],
      cuppings: [],
      documents: [],
      orders: [],
      shipments: [],
      movements: [],
      lots: [],
    });
    expect(empty.counts).toEqual({
      roastToday: 0,
      inProgress: 0,
      exceptions: 0,
      greenOnHandGrams: 0,
      quarantineGrams: 0,
    });
    expect(empty.todos).toHaveLength(0);

    const withDemo = buildWorkbenchModel({
      now: new Date("2026-11-18T02:00:00.000Z"),
      offline: true,
      roasts: [
        {
          id: "r1",
          batchCode: "RB-1",
          status: "roasting",
          createdAt: "2026-11-17T16:30:00.000Z",
          updatedAt: "2026-11-17T16:40:00.000Z",
          missing: [],
        },
      ],
      cuppings: [
        {
          id: "c1",
          status: "draft",
          roastBatchCode: "RB-DEMO",
          createdAt: "2026-11-18T00:00:00.000Z",
          isDemo: true,
        },
      ],
      documents: [],
      orders: [],
      shipments: [],
      movements: [],
      lots: [{ id: "l1", name: "隔离豆", onHandGrams: 2000, quarantinedQty: 2000 }],
    });
    expect(withDemo.demoExcluded).toBe(1);
    expect(withDemo.todos.some((item) => item.title.includes("RB-DEMO"))).toBe(false);
    expect(withDemo.counts?.roastToday).toBe(1);
    expect(withDemo.counts?.inProgress).toBe(1);
    expect(withDemo.inProgress[0]?.href).toBe("/production/roasts/r1");
    expect(withDemo.exceptions.some((item) => item.tone === "hold")).toBe(true);
    expect(withDemo.counts?.quarantineGrams).toBe(2000);
  });

  it("signed-out mode has no numeric stand-in", () => {
    const model = buildWorkbenchModel({
      now: new Date("2026-11-18T02:00:00.000Z"),
      offline: false,
      signedOut: true,
      roasts: [],
      cuppings: [],
      documents: [],
      orders: [],
      shipments: [],
      movements: [],
      lots: [],
    });
    expect(model.mode).toBe("signed-out");
    expect(model.counts).toBeNull();
  });
});
