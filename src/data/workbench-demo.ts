/**
 * @deprecated 工作台演示数据已统一到 `workbench-fixture.ts`。
 * 本文件保留类型与旧导出仅供历史对照，勿在新 UI 中引用。
 */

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

/** @deprecated 使用 DEMO_WORKBENCH_SNAPSHOT */
export const WB_TODOS: WorkbenchTodo[] = [];
export const WB_ALERTS: WorkbenchAlert[] = [];
export const WB_BATCH_STAGES: WorkbenchBatchStage[] = [];
export const WB_TREND_7D: WorkbenchTrendPoint[] = [];
export const WB_METRICS = {
  roastToday: { value: "0", fraction: "", unit: "炉", delta: "" },
  greenOnHand: { value: "0", fraction: "0", unit: "kg", delta: "" },
  holdKg: { value: "0", fraction: "0", unit: "kg", delta: "" },
};
