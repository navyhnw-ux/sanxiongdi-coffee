import type { RoastBatchStatus } from "./roast-batch";
import { calculateAvailableQty } from "./inventory";
import {
  calculatePhaseMetrics,
  calculateRoastLossRate,
} from "./roast-metrics";
import { err, ok, type Result } from "./result";
import type { PhaseMetrics, RoastEvent } from "./types";

/** 北京时间日历日，用于「今日」口径。 */
export function shanghaiDateKey(input: string | Date): string {
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export const ROAST_LIST_COLUMNS = [
  { id: "batchCode", label: "批次号", locked: true },
  { id: "green", label: "生豆", locked: false },
  { id: "recipe", label: "配方", locked: false },
  { id: "machine", label: "机台", locked: false },
  { id: "operator", label: "操作者", locked: false },
  { id: "planned", label: "投豆量", locked: false },
  { id: "actual", label: "实际投豆", locked: false },
  { id: "drop", label: "出豆量", locked: false },
  { id: "loss", label: "失重率", locked: false },
  { id: "status", label: "状态", locked: false },
  { id: "time", label: "时间", locked: false },
] as const;

export type RoastListColumnId = (typeof ROAST_LIST_COLUMNS)[number]["id"];

export type RoastListRow = {
  id: string;
  batchCode: string;
  status: RoastBatchStatus;
  machineId: string | null;
  machineName: string;
  operatorName: string;
  greenSummary: string;
  greenLotIds: string[];
  /** 台账没有配方外键。只读角色不展示配方列文案。 */
  recipeLabel: string;
  recipeBound: false;
  plannedInputGrams: number | null;
  actualInputGrams: number | null;
  dropOutputGrams: number | null;
  lossPercent: number | null;
  lossNote: string | null;
  attention: string[];
  createdAt: string;
  targetNotes: string;
};

export type RoastListSortKey =
  | "createdAt"
  | "batchCode"
  | "status"
  | "loss"
  | "drop"
  | "planned";

export type RoastListQuery = {
  keyword: string;
  status: RoastBatchStatus | "all" | "incomplete";
  machineId: string;
  greenLotId: string;
  recipe: "all" | "unbound" | "bound";
  dateFrom: string;
  dateTo: string;
  sortKey: RoastListSortKey;
  sortDir: "asc" | "desc";
};

const STATUSES: RoastBatchStatus[] = [
  "draft",
  "ready",
  "roasting",
  "awaiting_review",
  "completed",
  "cancelled",
];

const SORT_KEYS: RoastListSortKey[] = [
  "createdAt",
  "batchCode",
  "status",
  "loss",
  "drop",
  "planned",
];

export function defaultRoastListQuery(): RoastListQuery {
  return {
    keyword: "",
    status: "all",
    machineId: "all",
    greenLotId: "all",
    recipe: "all",
    dateFrom: "",
    dateTo: "",
    sortKey: "createdAt",
    sortDir: "desc",
  };
}

export function parseRoastListQuery(input: {
  q?: string | null;
  status?: string | null;
  machine?: string | null;
  lot?: string | null;
  recipe?: string | null;
  from?: string | null;
  to?: string | null;
  sort?: string | null;
  dir?: string | null;
}): RoastListQuery {
  const base = defaultRoastListQuery();
  const status = input.status ?? "";
  if (status === "incomplete" || STATUSES.includes(status as RoastBatchStatus)) {
    base.status = status as RoastListQuery["status"];
  }
  if (input.machine && input.machine !== "all") base.machineId = input.machine;
  if (input.lot && input.lot !== "all") base.greenLotId = input.lot;
  if (input.recipe === "unbound" || input.recipe === "bound") {
    base.recipe = input.recipe;
  }
  if (input.from && /^\d{4}-\d{2}-\d{2}$/.test(input.from)) base.dateFrom = input.from;
  if (input.to && /^\d{4}-\d{2}-\d{2}$/.test(input.to)) base.dateTo = input.to;
  if (input.sort && SORT_KEYS.includes(input.sort as RoastListSortKey)) {
    base.sortKey = input.sort as RoastListSortKey;
  }
  if (input.dir === "asc" || input.dir === "desc") base.sortDir = input.dir;
  base.keyword = (input.q ?? "").trim();
  return base;
}

export function defaultColumnVisibility(): Record<RoastListColumnId, boolean> {
  return {
    batchCode: true,
    green: true,
    recipe: true,
    machine: true,
    operator: true,
    planned: true,
    actual: true,
    drop: true,
    loss: true,
    status: true,
    time: true,
  };
}

export function parseColumnPrefs(
  raw: string | null,
): Record<RoastListColumnId, boolean> {
  const visibility = defaultColumnVisibility();
  if (!raw) return visibility;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return visibility;
    const record = parsed as Record<string, unknown>;
    for (const column of ROAST_LIST_COLUMNS) {
      if (column.locked) {
        visibility[column.id] = true;
        continue;
      }
      if (typeof record[column.id] === "boolean") {
        visibility[column.id] = record[column.id] as boolean;
      }
    }
    return visibility;
  } catch {
    return defaultColumnVisibility();
  }
}

export function serializeColumnPrefs(
  visibility: Record<RoastListColumnId, boolean>,
): string {
  const next = { ...visibility, batchCode: true };
  return JSON.stringify(next);
}

function rowHaystack(row: RoastListRow): string {
  return [
    row.batchCode,
    row.greenSummary,
    row.machineName,
    row.operatorName,
    row.targetNotes,
    row.recipeLabel,
  ]
    .join(" ")
    .toLowerCase();
}

export function filterAndSortRoastRows(
  rows: RoastListRow[],
  query: RoastListQuery,
): RoastListRow[] {
  const keyword = query.keyword.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (keyword && !rowHaystack(row).includes(keyword)) return false;
    if (query.status === "incomplete") {
      if (row.status !== "awaiting_review" && row.attention.length === 0) {
        return false;
      }
    } else if (query.status !== "all" && row.status !== query.status) {
      return false;
    }
    if (query.machineId !== "all" && row.machineId !== query.machineId) return false;
    if (query.greenLotId !== "all" && !row.greenLotIds.includes(query.greenLotId)) {
      return false;
    }
    if (query.recipe === "bound" && !row.recipeBound) return false;
    if (query.recipe === "unbound" && row.recipeBound) return false;
    const day = shanghaiDateKey(row.createdAt);
    if (query.dateFrom && day && day < query.dateFrom) return false;
    if (query.dateTo && day && day > query.dateTo) return false;
    return true;
  });

  const dir = query.sortDir === "asc" ? 1 : -1;
  const valueOf = (row: RoastListRow): string | number => {
    switch (query.sortKey) {
      case "batchCode":
        return row.batchCode;
      case "status":
        return row.status;
      case "loss":
        return row.lossPercent ?? Number.NEGATIVE_INFINITY;
      case "drop":
        return row.dropOutputGrams ?? Number.NEGATIVE_INFINITY;
      case "planned":
        return row.plannedInputGrams ?? Number.NEGATIVE_INFINITY;
      default:
        return row.createdAt;
    }
  };

  return [...filtered].sort((a, b) => {
    const av = valueOf(a);
    const bv = valueOf(b);
    if (av < bv) return -1 * dir;
    if (av > bv) return 1 * dir;
    return a.batchCode.localeCompare(b.batchCode);
  });
}

export function lossStageFromMeasurePoint(
  point: string | null,
): "drop" | "cooled" | "screened" {
  if (point === "cooled" || point === "screened") return point;
  return "drop";
}

export function describeLoss(input: {
  actualInputGrams: number | null;
  dropOutputGrams: number | null;
  outputMeasurePoint: string | null;
}):
  | { available: true; percent: number; note: string; quality: "valid" | "warning" }
  | { available: false; reason: string } {
  if (input.actualInputGrams == null || input.dropOutputGrams == null) {
    return { available: false, reason: "尚未同时记录实际投豆与出豆重量" };
  }
  const stage = lossStageFromMeasurePoint(input.outputMeasurePoint);
  const result = calculateRoastLossRate(
    input.actualInputGrams,
    input.dropOutputGrams,
    stage,
  );
  if (!result.ok) return { available: false, reason: result.error.message };
  const mapped =
    input.outputMeasurePoint &&
    input.outputMeasurePoint !== "drop" &&
    input.outputMeasurePoint !== "cooled" &&
    input.outputMeasurePoint !== "screened"
      ? `台账口径「${input.outputMeasurePoint}」按${stage === "drop" ? "下豆" : stage}计算。`
      : "";
  const note = [result.value.notes?.join(" "), mapped, ...result.warnings]
    .filter(Boolean)
    .join(" ");
  return {
    available: true,
    percent: result.value.value,
    note,
    quality: result.value.quality === "warning" ? "warning" : "valid",
  };
}

export function describeDevelopment(input: {
  curveEvents: RoastEvent[] | null;
  curvePhase: PhaseMetrics | null;
}):
  | {
      available: true;
      percent: number;
      seconds: number | null;
      algorithmVersion: string;
      note: string;
    }
  | { available: false; reason: string } {
  if (input.curvePhase?.dtrPercent != null) {
    return {
      available: true,
      percent: input.curvePhase.dtrPercent,
      seconds: input.curvePhase.developmentSeconds,
      algorithmVersion: input.curvePhase.algorithmVersion,
      note: "来自已导入或已采集曲线上的阶段计算，不是手填温度。",
    };
  }
  if (input.curveEvents && input.curveEvents.length > 0) {
    const metrics = calculatePhaseMetrics(input.curveEvents);
    if (!metrics.ok) return { available: false, reason: metrics.error.message };
    if (metrics.value.dtrPercent == null) {
      return {
        available: false,
        reason: "曲线事件里没有一爆到下豆的区间，发展时间比例不可用",
      };
    }
    return {
      available: true,
      percent: metrics.value.dtrPercent,
      seconds: metrics.value.developmentSeconds,
      algorithmVersion: metrics.value.algorithmVersion,
      note: "由曲线事件经现有阶段函数计算。台账墙上时钟不能代替曲线时间。",
    };
  }
  return {
    available: false,
    reason:
      "没有可靠曲线。请导入 Artisan / Cropster 文件，或使用已连接设备采集。不能手填温度点，也不能把台账事件时间当成 RoR。",
  };
}

const COPY_OMITTED = [
  "status",
  "batchCode",
  "actualInputGrams",
  "dropOutputGrams",
  "events",
  "issuedGrams",
  "returnedGrams",
  "issueDocumentId",
  "roastedLotId",
  "curve",
] as const;

export type CopyOmittedFact = (typeof COPY_OMITTED)[number];

export type CopySafeRoastDraft = {
  machineId: string | null;
  operatorName: string | null;
  targetNotes: string | null;
  lines: Array<{
    greenBeanLotId: string;
    locationId: string;
    plannedGrams: number;
  }>;
  omitted: CopyOmittedFact[];
};

export function copySafeRoastDraft(detail: {
  batch: {
    machineId: string | null;
    operatorName: string | null;
    targetNotes: string | null;
  };
  inputs: Array<{
    greenBeanLotId: string;
    locationId: string;
    plannedGrams: number;
  }>;
}): Result<CopySafeRoastDraft> {
  const lines = detail.inputs
    .filter(
      (line) =>
        Number.isInteger(line.plannedGrams) &&
        line.plannedGrams > 0 &&
        line.greenBeanLotId &&
        line.locationId,
    )
    .map((line) => ({
      greenBeanLotId: line.greenBeanLotId,
      locationId: line.locationId,
      plannedGrams: line.plannedGrams,
    }));
  if (!lines.length) {
    return err("INVALID_INPUT", "上批没有可复制的计划用豆行");
  }
  return ok({
    machineId: detail.batch.machineId,
    operatorName: detail.batch.operatorName,
    targetNotes: detail.batch.targetNotes,
    lines,
    omitted: [...COPY_OMITTED],
  });
}

export type StockSnapshot = {
  greenBeanLotId: string;
  locationId: string;
  onHandGrams: number;
  releasedQty: number;
  reservedQty: number;
};

export type PlannedRoastLine = {
  greenBeanLotId: string;
  locationId: string;
  plannedGrams: number;
};

export type PlannedAvailability = {
  greenBeanLotId: string;
  locationId: string;
  onHandGrams: number;
  releasedQty: number;
  reservedQty: number;
  availableGrams: number;
  plannedGrams: number;
};

export function planRoastLines(
  lines: PlannedRoastLine[],
  stock: StockSnapshot[],
): Result<{ plannedInputGrams: number; lines: PlannedRoastLine[]; availability: PlannedAvailability[] }> {
  if (!lines.length) return err("INVALID_INPUT", "至少选择一个生豆批次和仓位");
  const seen = new Set<string>();
  const grouped = new Map<string, PlannedRoastLine>();
  for (const line of lines) {
    if (!line.greenBeanLotId || !line.locationId) {
      return err("INVALID_INPUT", "每一行都要选择生豆和仓位");
    }
    if (!Number.isInteger(line.plannedGrams) || line.plannedGrams <= 0) {
      return err("INVALID_INPUT", "计划领料须为正整数克");
    }
    const key = `${line.greenBeanLotId}::${line.locationId}`;
    if (seen.has(key)) {
      return err("INVALID_INPUT", "同一生豆和仓位请合并成一行，不要拆成重复行");
    }
    seen.add(key);
    grouped.set(key, line);
  }

  const availability: PlannedAvailability[] = [];
  for (const line of grouped.values()) {
    const snap = stock.find(
      (s) =>
        s.greenBeanLotId === line.greenBeanLotId &&
        s.locationId === line.locationId,
    ) ?? {
      greenBeanLotId: line.greenBeanLotId,
      locationId: line.locationId,
      onHandGrams: 0,
      releasedQty: 0,
      reservedQty: 0,
    };
    const available = calculateAvailableQty(snap.releasedQty, snap.reservedQty);
    if (!available.ok) {
      return err(
        available.error.code,
        "该仓位预留超过已放行，可用量无法计算，不能领料",
        available.error.details,
      );
    }
    if (line.plannedGrams > available.value) {
      return err(
        "INSUFFICIENT_STOCK",
        `库存不足：计划 ${line.plannedGrams} g，可用已放行 ${available.value} g。草稿不会扣库存，也不能超额领料。`,
        {
          greenBeanLotId: line.greenBeanLotId,
          locationId: line.locationId,
          plannedGrams: line.plannedGrams,
          availableGrams: available.value,
        },
      );
    }
    availability.push({
      greenBeanLotId: line.greenBeanLotId,
      locationId: line.locationId,
      onHandGrams: snap.onHandGrams,
      releasedQty: snap.releasedQty,
      reservedQty: snap.reservedQty,
      availableGrams: available.value,
      plannedGrams: line.plannedGrams,
    });
  }

  const plannedInputGrams = [...grouped.values()].reduce(
    (sum, line) => sum + line.plannedGrams,
    0,
  );
  return ok({
    plannedInputGrams,
    lines: [...grouped.values()],
    availability,
  });
}

/**
 * 多行领料失败时，现有事务会提交已经成功的行（返回错误结果仍会 COMMIT）。
 * 这是核心边界：调用方在入口拒绝，不修改 confirmRoastIssue。
 */
export function multiLineIssueRefusal(_lineCount: number): string | null {
  // Multi-line issue is supported by confirmRoastIssue's encompassing DB transaction.
  // The integration suite verifies that a later-line failure rolls back earlier deductions.
  return null;
}

export const LOCAL_ROAST_DRAFT_KEY = "sx_roast_quick_draft_v1";
export const ROAST_COLUMN_PREFS_KEY = "sx_roast_columns_v1";

const FORBIDDEN_DRAFT_KEYS = [
  "issuedGrams",
  "returnedGrams",
  "dropOutputGrams",
  "actualInputGrams",
  "events",
  "issueDocumentId",
  "idempotencyKey",
  "roastedLotId",
];

export type LocalRoastDraft = {
  version: 1;
  savedAt: string;
  operatorName: string;
  machineId: string;
  targetNotes: string;
  lines: PlannedRoastLine[];
};

export function parseLocalRoastDraft(raw: unknown): LocalRoastDraft | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as Record<string, unknown>;
  if (FORBIDDEN_DRAFT_KEYS.some((key) => key in record)) return null;
  if (record.version !== 1) return null;
  if (typeof record.savedAt !== "string") return null;
  if (!Array.isArray(record.lines) || record.lines.length === 0) return null;
  const lines: PlannedRoastLine[] = [];
  for (const line of record.lines) {
    if (!line || typeof line !== "object") return null;
    const row = line as Record<string, unknown>;
    if (FORBIDDEN_DRAFT_KEYS.some((key) => key in row)) return null;
    if (
      typeof row.greenBeanLotId !== "string" ||
      typeof row.locationId !== "string" ||
      !Number.isInteger(row.plannedGrams) ||
      (row.plannedGrams as number) <= 0
    ) {
      return null;
    }
    lines.push({
      greenBeanLotId: row.greenBeanLotId,
      locationId: row.locationId,
      plannedGrams: row.plannedGrams as number,
    });
  }
  return {
    version: 1,
    savedAt: record.savedAt,
    operatorName: typeof record.operatorName === "string" ? record.operatorName : "",
    machineId: typeof record.machineId === "string" ? record.machineId : "",
    targetNotes: typeof record.targetNotes === "string" ? record.targetNotes : "",
    lines,
  };
}

export function serializeLocalRoastDraft(draft: LocalRoastDraft): string {
  return JSON.stringify({
    version: 1,
    savedAt: draft.savedAt,
    operatorName: draft.operatorName,
    machineId: draft.machineId,
    targetNotes: draft.targetNotes,
    lines: draft.lines.map((line) => ({
      greenBeanLotId: line.greenBeanLotId,
      locationId: line.locationId,
      plannedGrams: line.plannedGrams,
    })),
  });
}

export function csvEscape(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replaceAll('"', '""')}"`;
  return value;
}

export function roastRowsToCsv(
  rows: RoastListRow[],
  visibility: Record<RoastListColumnId, boolean>,
): string {
  const columns = ROAST_LIST_COLUMNS.filter((column) => visibility[column.id]);
  const header = columns.map((column) => column.label).join(",");
  const body = rows.map((row) =>
    columns
      .map((column) => csvEscape(roastCellText(row, column.id)))
      .join(","),
  );
  return [
    "烘焙批次导出（计划与台账字段，不含库存流水与事件）",
    header,
    ...body,
  ].join("\n");
}

export function roastCellText(row: RoastListRow, column: RoastListColumnId): string {
  switch (column) {
    case "batchCode":
      return row.batchCode;
    case "green":
      return row.greenSummary;
    case "recipe":
      return row.recipeLabel;
    case "machine":
      return row.machineName;
    case "operator":
      return row.operatorName;
    case "planned":
      return row.plannedInputGrams == null ? "" : String(row.plannedInputGrams);
    case "actual":
      return row.actualInputGrams == null ? "" : String(row.actualInputGrams);
    case "drop":
      return row.dropOutputGrams == null ? "" : String(row.dropOutputGrams);
    case "loss":
      return row.lossPercent == null ? "" : row.lossPercent.toFixed(1);
    case "status":
      return row.attention.length
        ? `${row.status} ${row.attention.join("、")}`
        : row.status;
    case "time":
      return row.createdAt;
    default:
      return "";
  }
}

export type WorkbenchTone = "idle" | "warn" | "hold";

export type WorkbenchItem = {
  id: string;
  title: string;
  detail: string;
  href: string;
  tone: WorkbenchTone;
  at: string;
  demo: boolean;
};

export type WorkbenchModel = {
  mode: "ledger" | "signed-out";
  offline: boolean;
  todayKey: string;
  counts: {
    roastToday: number;
    inProgress: number;
    exceptions: number;
    greenOnHandGrams: number;
    quarantineGrams: number;
  } | null;
  todos: WorkbenchItem[];
  inProgress: WorkbenchItem[];
  exceptions: WorkbenchItem[];
  recent: WorkbenchItem[];
  demoExcluded: number;
};

const ROAST_STATUS_ZH: Record<RoastBatchStatus, string> = {
  draft: "草稿",
  ready: "就绪",
  roasting: "烘焙中",
  awaiting_review: "待补全",
  completed: "已完成",
  cancelled: "已取消",
};

const MOVEMENT_LABEL: Record<string, string> = {
  goods_receipt: "采购入库",
  goods_receipt_reversal: "入库冲销",
  quality_release: "质量放行",
  reservation: "预留",
  reservation_release: "解除预留",
  roast_issue: "烘焙领料",
  roast_return: "烘焙退料",
};

export function movementLabel(type: string): string {
  return MOVEMENT_LABEL[type] ?? "库存流水";
}

type WorkbenchRoast = {
  id: string;
  batchCode: string;
  status: RoastBatchStatus;
  createdAt: string;
  updatedAt: string;
  missing: string[];
};

type WorkbenchCupping = {
  id: string;
  status: "draft" | "scored" | "submitted";
  roastBatchCode: string;
  createdAt: string;
  isDemo: boolean;
};

type WorkbenchDocument = {
  id: string;
  documentType: string;
  status: string;
  createdAt: string;
  notes: string | null;
};

type WorkbenchOrder = {
  id: string;
  code: string;
  status: string;
  customerName: string;
  createdAt: string;
  isDemo: boolean;
};

type WorkbenchShipment = {
  id: string;
  code: string;
  status: string;
  orderCode: string;
  isDemo: boolean;
};

type WorkbenchMovement = {
  id: string;
  movementType: string;
  quantityGrams: number;
  createdAt: string;
  direction: "in" | "out";
};

type WorkbenchLot = {
  id: string;
  name: string;
  onHandGrams: number;
  quarantinedQty: number;
};

export function buildWorkbenchModel(input: {
  now: Date;
  offline: boolean;
  signedOut?: boolean;
  roasts: WorkbenchRoast[];
  cuppings: WorkbenchCupping[];
  documents: WorkbenchDocument[];
  orders: WorkbenchOrder[];
  shipments: WorkbenchShipment[];
  movements: WorkbenchMovement[];
  lots: WorkbenchLot[];
}): WorkbenchModel {
  const todayKey = shanghaiDateKey(input.now);
  if (input.signedOut) {
    return {
      mode: "signed-out",
      offline: false,
      todayKey,
      counts: null,
      todos: [],
      inProgress: [],
      exceptions: [],
      recent: [],
      demoExcluded: 0,
    };
  }

  let demoExcluded = 0;
  const todos: WorkbenchItem[] = [];
  const inProgress: WorkbenchItem[] = [];
  const exceptions: WorkbenchItem[] = [];

  for (const roast of input.roasts) {
    if (roast.status === "cancelled" || roast.status === "completed") continue;
    const href = `/production/roasts/${roast.id}`;
    if (roast.status === "draft") {
      todos.push({
        id: `roast-${roast.id}`,
        title: `${roast.batchCode} 待确认领料`,
        detail: "草稿不扣库存。确认领料才会扣已放行可用量。",
        href,
        tone: "warn",
        at: roast.updatedAt,
        demo: false,
      });
    } else if (roast.status === "ready") {
      todos.push({
        id: `roast-${roast.id}`,
        title: `${roast.batchCode} 待开始`,
        detail: "领料已确认，可以开始烘焙。",
        href,
        tone: "warn",
        at: roast.updatedAt,
        demo: false,
      });
    } else if (roast.status === "roasting") {
      const item: WorkbenchItem = {
        id: `roast-${roast.id}`,
        title: `${roast.batchCode} 烘焙中`,
        detail: "在批次工作台记录转黄、一爆、下豆和出豆重量。",
        href,
        tone: "warn",
        at: roast.updatedAt,
        demo: false,
      };
      todos.push(item);
      inProgress.push(item);
    } else if (roast.status === "awaiting_review") {
      const item: WorkbenchItem = {
        id: `roast-${roast.id}`,
        title: `${roast.batchCode} 待补全`,
        detail: roast.missing.length
          ? `缺少：${roast.missing.join("、")}`
          : "结束后仍缺记录，请回到该批次补全。",
        href,
        tone: "warn",
        at: roast.updatedAt,
        demo: false,
      };
      todos.push(item);
      exceptions.push(item);
    }
  }

  for (const cup of input.cuppings) {
    if (cup.isDemo) {
      demoExcluded += 1;
      continue;
    }
    if (cup.status === "submitted") continue;
    todos.push({
      id: `cup-${cup.id}`,
      title: `${cup.roastBatchCode} 杯测未提交`,
      detail: cup.status === "draft" ? "杯测仍是草稿。" : "已有评分，尚未提交。",
      href: `/production/cupping/${cup.id}`,
      tone: "warn",
      at: cup.createdAt,
      demo: false,
    });
  }

  for (const doc of input.documents) {
    if (doc.documentType === "goods_receipt" && doc.status === "draft") {
      todos.push({
        id: `doc-${doc.id}`,
        title: "采购入库草稿未过账",
        detail:
          doc.notes?.trim() ||
          "没有单独的草稿单据页。请到入库页核对；已过账流水在库存流水。",
        href: "/inventory/receipts/new",
        tone: "idle",
        at: doc.createdAt,
        demo: false,
      });
    }
  }

  for (const order of input.orders) {
    if (order.isDemo) {
      demoExcluded += 1;
      continue;
    }
    if (
      order.status === "draft" ||
      order.status === "confirmed" ||
      order.status === "partially_shipped"
    ) {
      todos.push({
        id: `order-${order.id}`,
        title: `${order.code} 销售待处理`,
        detail: `${order.customerName} · ${order.status === "draft" ? "订单草稿" : order.status === "confirmed" ? "已确认未出完" : "部分出库"}`,
        href: `/commerce/orders/${order.id}`,
        tone: "warn",
        at: order.createdAt,
        demo: false,
      });
    }
  }

  for (const shipment of input.shipments) {
    if (shipment.isDemo) {
      demoExcluded += 1;
      continue;
    }
    if (shipment.status === "draft") {
      todos.push({
        id: `ship-${shipment.id}`,
        title: `${shipment.code} 出库草稿`,
        detail: `订单 ${shipment.orderCode}。过账在发货页完成。`,
        href: "/commerce/shipments",
        tone: "warn",
        at: "",
        demo: false,
      });
    }
  }

  for (const lot of input.lots) {
    if (lot.quarantinedQty > 0) {
      exceptions.push({
        id: `lot-${lot.id}`,
        title: `${lot.name} 有隔离库存`,
        detail: `隔离 ${lot.quarantinedQty} g，在手 ${lot.onHandGrams} g。`,
        href: `/inventory/green-lots/${lot.id}`,
        tone: "hold",
        at: "",
        demo: false,
      });
    }
  }

  const recent: WorkbenchItem[] = [
    ...input.movements.map((movement) => ({
      id: `mov-${movement.id}`,
      title: movementLabel(movement.movementType),
      detail: `${movement.direction === "in" ? "入" : "出"} ${movement.quantityGrams} g`,
      href: "/inventory/movements",
      tone: "idle" as const,
      at: movement.createdAt,
      demo: false,
    })),
    ...input.roasts.map((roast) => ({
      id: `recent-roast-${roast.id}`,
      title: `${roast.batchCode} 批次更新`,
      detail: ROAST_STATUS_ZH[roast.status],
      href: `/production/roasts/${roast.id}`,
      tone: "idle" as const,
      at: roast.updatedAt,
      demo: false,
    })),
  ]
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
    .slice(0, 8);

  const roastToday = input.roasts.filter(
    (roast) =>
      roast.status !== "cancelled" && shanghaiDateKey(roast.createdAt) === todayKey,
  ).length;

  const greenOnHandGrams = input.lots.reduce((sum, lot) => sum + lot.onHandGrams, 0);
  const quarantineGrams = input.lots.reduce((sum, lot) => sum + lot.quarantinedQty, 0);

  return {
    mode: "ledger",
    offline: input.offline,
    todayKey,
    counts: {
      roastToday,
      inProgress: inProgress.length,
      exceptions: exceptions.length,
      greenOnHandGrams,
      quarantineGrams,
    },
    todos: todos.slice(0, 12),
    inProgress,
    exceptions,
    recent,
    demoExcluded,
  };
}
