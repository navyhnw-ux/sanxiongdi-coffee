/**
 * 【演示数据】仅用于 Sprint 0 工作台原型。
 * 不是真实业务过账记录；后续 Sprint 接入库存服务后替换。
 */

export const DEMO_LABEL = "演示数据";

export type DemoTaskSummary = {
  pendingRoasts: number;
  pendingCuppings: number;
  pendingShipments: number;
};

export type DemoInboxItem = {
  id: string;
  title: string;
  href: string;
  severity: "warning" | "info";
};

export type DemoActivity = {
  id: string;
  batchCode: string;
  action: string;
  at: string;
  status: "draft" | "roasting" | "awaiting_review" | "completed" | "posted";
};

export type DemoGreenLot = {
  id: string;
  name: string;
  supplierLotCode: string;
  process: string;
  variety: string;
  moisturePercent: number | null;
  onHandGrams: number;
  reservedGrams: number;
  releasedGrams: number;
  qualityStatus: "pending" | "released" | "quarantined";
};

/** @deprecated 顶栏请用 /api/studio/sync 上下文；勿再硬编码冒充真实工作室 */
export const demoStudio = {
  name: "演示工作室",
  isDemo: true as const,
};

/**
 * 工作台样例摘要/待办/活动的唯一运行时来源见
 * `src/data/workbench-fixture.ts`（DEMO_WORKBENCH_SNAPSHOT）。
 * 以下常量仅保留类型兼容，数值与 fixture 对齐。
 */
export const demoTaskSummary: DemoTaskSummary = {
  pendingRoasts: 2,
  pendingCuppings: 1,
  pendingShipments: 1,
};

export const demoInbox: DemoInboxItem[] = [
  {
    id: "inbox-1",
    title: "2 个烘焙批次缺少下豆重量",
    href: "/production/roasts",
    severity: "warning",
  },
  {
    id: "inbox-2",
    title: "1 个熟豆批次等待质检",
    href: "/production/cupping",
    severity: "warning",
  },
  {
    id: "inbox-3",
    title: "1 笔订单尚未分配库存",
    href: "/commerce/orders",
    severity: "info",
  },
];

export const demoActivities: DemoActivity[] = [
  {
    id: "act-1",
    batchCode: "RB-261114-003",
    action: "结束烘焙，待补全下豆重量",
    at: "2026-11-14T08:42:00.000Z",
    status: "awaiting_review",
  },
  {
    id: "act-2",
    batchCode: "SH-261115-01",
    action: "创建出库单",
    at: "2026-11-15T02:10:00.000Z",
    status: "draft",
  },
  {
    id: "act-3",
    batchCode: "CS-261115-01",
    action: "开始杯测会话",
    at: "2026-11-15T03:00:00.000Z",
    status: "roasting",
  },
];

export const demoGreenLots: DemoGreenLot[] = [
  {
    id: "lot-1",
    name: "埃塞俄比亚 · 西达摩",
    supplierLotCode: "ET-SD-2026-08",
    process: "水洗",
    variety: "74110",
    moisturePercent: 11.2,
    onHandGrams: 14000,
    reservedGrams: 1500,
    releasedGrams: 14000,
    qualityStatus: "released",
  },
  {
    id: "lot-2",
    name: "哥伦比亚 · 蕙兰",
    supplierLotCode: "CO-HU-2026-11",
    process: "水洗",
    variety: "Caturra",
    moisturePercent: null,
    onHandGrams: 8500,
    reservedGrams: 0,
    releasedGrams: 0,
    qualityStatus: "pending",
  },
];
