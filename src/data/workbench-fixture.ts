/**
 * 工作台统一演示 fixture（唯一演示数据源）。
 * 真实模式不得回退到本文件填充业务数字。
 */

import {
  demoActivities,
  demoInbox,
  demoTaskSummary,
  type DemoActivity,
  type DemoInboxItem,
  type DemoTaskSummary,
} from "@/data/demo";

export type WorkbenchDataMode = "demo" | "live";

export type WorkbenchLoadState =
  | "loading"
  | "ready"
  | "empty"
  | "unavailable"
  | "error";

export type WorkbenchProductionRow = {
  id: string;
  batchCode: string;
  beanOrRecipe: string;
  greenLotCode: string;
  chargeGrams: number | null;
  statusLabel: string;
  statusTone: "warn" | "pass" | "hold" | "idle";
  href: string;
};

export type WorkbenchSnapshot = {
  mode: WorkbenchDataMode;
  loadState: WorkbenchLoadState;
  errorMessage?: string;
  summary: DemoTaskSummary;
  production: WorkbenchProductionRow[];
  inbox: DemoInboxItem[];
  activities: DemoActivity[];
  studioLabel: string;
};

/** 演示模式下的唯一样例快照 */
export const DEMO_WORKBENCH_SNAPSHOT: WorkbenchSnapshot = {
  mode: "demo",
  loadState: "ready",
  studioLabel: "演示工作室",
  summary: demoTaskSummary,
  production: [
    {
      id: "p1",
      batchCode: "RB-261114-005",
      beanOrRecipe: "耶加雪菲 · 日晒",
      greenLotCode: "GBL-261110-YRG",
      chargeGrams: 12000,
      statusLabel: "烘焙中",
      statusTone: "pass",
      href: "/production/live",
    },
    {
      id: "p2",
      batchCode: "RB-261114-003",
      beanOrRecipe: "哥伦比亚 · 水洗",
      greenLotCode: "GBL-261108-COL",
      chargeGrams: 10000,
      statusLabel: "待杯测",
      statusTone: "warn",
      href: "/production/cupping",
    },
    {
      id: "p3",
      batchCode: "RB-261115-001",
      beanOrRecipe: "拼配 Espresso",
      greenLotCode: "多 Lot",
      chargeGrams: null,
      statusLabel: "草稿",
      statusTone: "idle",
      href: "/production/roasts",
    },
  ],
  inbox: demoInbox,
  activities: demoActivities,
};

export function liveUnavailableSnapshot(
  studioLabel = "未选择工作室",
): WorkbenchSnapshot {
  return {
    mode: "live",
    loadState: "unavailable",
    studioLabel,
    summary: { pendingRoasts: 0, pendingCuppings: 0, pendingShipments: 0 },
    production: [],
    inbox: [],
    activities: [],
  };
}
