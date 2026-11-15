/** 工作台演示数据（带演示徽标，非实库存） */

export type WorkbenchTodo = {
  id: string;
  kind: "roast" | "cupping" | "release" | "ship";
  title: string;
  detail: string;
  href: string;
  tone: "warn" | "hold" | "pass" | "neutral";
};

export type WorkbenchAlert = {
  id: string;
  title: string;
  detail: string;
  href: string;
  kind: "stock" | "hold";
};

export type WorkbenchBatchStage = {
  id: string;
  code: string;
  stage: string;
  stageIndex: number;
  stages: string[];
  href: string;
};

export type WorkbenchTrendPoint = {
  day: string;
  yieldKg: number;
  lossKg: number;
};

export const WB_TODOS: WorkbenchTodo[] = [
  {
    id: "t1",
    kind: "roast",
    title: "待烘焙 2 炉",
    detail: "RB-261115-001 草稿 · RB-261114-005 可开炉",
    href: "/production/roasts",
    tone: "warn",
  },
  {
    id: "t2",
    kind: "cupping",
    title: "待杯测 1 场",
    detail: "CS-261115-01 进行中",
    href: "/production/cupping",
    tone: "warn",
  },
  {
    id: "t3",
    kind: "release",
    title: "待放行 96 kg",
    detail: "杯测通过后可放行入熟豆仓",
    href: "/inventory",
    tone: "warn",
  },
  {
    id: "t4",
    kind: "ship",
    title: "待出库 1 单",
    detail: "SH-261115-01 待拣货",
    href: "/commerce/shipments",
    tone: "neutral",
  },
];

export const WB_ALERTS: WorkbenchAlert[] = [
  {
    id: "a1",
    kind: "stock",
    title: "生豆库存偏低",
    detail: "耶加雪菲可发 < 15 kg（阈值 20 kg）",
    href: "/inventory",
  },
  {
    id: "a2",
    kind: "hold",
    title: "隔离 1 批 · 24 kg",
    detail: "GBL-261110-YRG 水分偏高 · 可追流程",
    href: "/production/flow",
  },
];

export const WB_BATCH_STAGES: WorkbenchBatchStage[] = [
  {
    id: "b1",
    code: "RB-261114-005",
    stage: "烘焙中",
    stageIndex: 3,
    stages: ["入库", "质检", "排产", "烘焙", "杯测", "放行", "出库"],
    href: "/production/live",
  },
  {
    id: "b2",
    code: "RB-261114-003",
    stage: "待杯测",
    stageIndex: 4,
    stages: ["入库", "质检", "排产", "烘焙", "杯测", "放行", "出库"],
    href: "/production/cupping",
  },
  {
    id: "b3",
    code: "GBL-261110-YRG",
    stage: "隔离",
    stageIndex: 1,
    stages: ["入库", "质检", "隔离"],
    href: "/production/flow",
  },
];

/** 近 7 日：产量=下豆 kg；损耗=领料−下豆（演示口径） */
export const WB_TREND_7D: WorkbenchTrendPoint[] = [
  { day: "11/09", yieldKg: 42, lossKg: 3.2 },
  { day: "11/10", yieldKg: 56, lossKg: 4.1 },
  { day: "11/11", yieldKg: 48, lossKg: 3.6 },
  { day: "11/12", yieldKg: 61, lossKg: 5.0 },
  { day: "11/13", yieldKg: 52, lossKg: 3.8 },
  { day: "11/14", yieldKg: 66, lossKg: 4.6 },
  { day: "11/15", yieldKg: 38, lossKg: 2.9 },
];

export const WB_METRICS = {
  roastToday: { value: "3", fraction: "", unit: "炉", delta: "较昨日 +1" },
  greenOnHand: { value: "186", fraction: "0", unit: "kg", delta: "可发" },
  holdKg: { value: "24", fraction: "0", unit: "kg", delta: "隔离中" },
};
