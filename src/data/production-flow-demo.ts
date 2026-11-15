/** 生产流程总览演示图（风格样板；带「演示数据」徽标） */

export type FlowStatus = "pass" | "warn" | "hold" | "neutral";

export type FlowStageId =
  | "intake"
  | "qc"
  | "plan"
  | "roast"
  | "cupping"
  | "release"
  | "roasted"
  | "ship"
  | "quarantine";

export type FlowStageNode = {
  id: FlowStageId;
  label: string;
  href: string;
  count: number;
  countUnit: string;
  secondary: string;
  status: FlowStatus;
  statusLabel: string;
  /** 主指标：合格率等 */
  metricValue: string;
  metricLabel: string;
  pending: number;
  isHoldPath: boolean;
  isProblemSource: boolean;
  summary: string;
  /** 卡片上直接展示的异常摘要 */
  exceptionLine?: string;
  /** 仅当数据明确给出时显示进度条 0–100 */
  progress?: number;
  relatedLots: { code: string; note: string; hold?: boolean }[];
};

export type FlowEdgeDemo = {
  id: string;
  source: FlowStageId;
  target: FlowStageId;
  kg: number;
  rateLabel: string;
  kind: "main" | "branch" | "return" | "hold";
};

export type FlowTimelinePoint = {
  day: string;
  kg: number;
  holdKg: number;
};

export const FLOW_HOLD_PATH: FlowStageId[] = [
  "intake",
  "qc",
  "quarantine",
];

export const FLOW_STAGES: FlowStageNode[] = [
  {
    id: "intake",
    label: "生豆入库",
    href: "/inventory",
    count: 3,
    countUnit: "批",
    secondary: "186.0 kg",
    status: "hold",
    statusLabel: "含隔离源",
    metricValue: "186",
    metricLabel: "本周入库 kg",
    pending: 0,
    isHoldPath: true,
    isProblemSource: true,
    exceptionLine: "异常批次 GBL-261110-YRG · 水分偏高 · 待复检",
    summary:
      "本周入库 3 批生豆。其中 GBL-261110-YRG 水分偏高，已进入隔离追溯链。",
    relatedLots: [
      {
        code: "GBL-261110-YRG",
        note: "耶加雪菲 · 水分 12.8% · 问题源头",
        hold: true,
      },
      { code: "GBL-261112-HND", note: "洪都拉斯 · 已放行" },
      { code: "GBL-261113-COL", note: "哥伦比亚 · 待复测" },
    ],
  },
  {
    id: "qc",
    label: "质检 / 复测",
    href: "/inventory",
    count: 3,
    countUnit: "批",
    secondary: "待办 1",
    status: "warn",
    statusLabel: "待复测",
    metricValue: "87%",
    metricLabel: "本周合格率",
    pending: 1,
    isHoldPath: true,
    isProblemSource: false,
    exceptionLine: "异常批次 GBL-261110-YRG · 复测不过 · 转入隔离",
    summary: "2 批放行，1 批复测不过转入隔离。合格率按重量计。",
    relatedLots: [
      { code: "GBL-261110-YRG", note: "复测不过 → 隔离", hold: true },
      { code: "GBL-261113-COL", note: "待第二次复测" },
    ],
  },
  {
    id: "plan",
    label: "排产",
    href: "/production/roasts",
    count: 4,
    countUnit: "炉",
    secondary: "待开 1",
    status: "warn",
    statusLabel: "待开炉",
    metricValue: "4",
    metricLabel: "今日计划炉次",
    pending: 1,
    isHoldPath: false,
    isProblemSource: false,
    summary: "今日排产 4 炉，1 炉待开。不含已隔离生豆。",
    relatedLots: [
      { code: "RB-261115-001", note: "草稿 · 待开炉" },
      { code: "RB-261114-005", note: "烘焙中" },
    ],
  },
  {
    id: "roast",
    label: "烘焙批次",
    href: "/production/roasts",
    count: 4,
    countUnit: "批",
    secondary: "进行中 3",
    status: "pass",
    statusLabel: "烘焙中",
    metricValue: "108",
    metricLabel: "今日下豆 kg",
    pending: 3,
    isHoldPath: false,
    isProblemSource: false,
    summary: "3 批烘焙中，1 批草稿。下豆量合计 108 kg。",
    relatedLots: [
      { code: "RB-261114-005", note: "烘焙中 · 演示烘焙师" },
      { code: "RB-261114-004", note: "烘焙中" },
    ],
  },
  {
    id: "cupping",
    label: "杯测评分",
    href: "/production/cupping",
    count: 2,
    countUnit: "场",
    secondary: "待办 1",
    status: "warn",
    statusLabel: "进行中",
    metricValue: "89%",
    metricLabel: "通过率",
    pending: 1,
    isHoldPath: false,
    isProblemSource: false,
    summary: "1 场已提交，1 场进行中。未通过批次退回重焙排队。",
    relatedLots: [
      { code: "CS-261114-01", note: "已提交 · 通过" },
      { code: "CS-261115-01", note: "进行中" },
    ],
  },
  {
    id: "release",
    label: "放行 / 隔离",
    href: "/inventory",
    count: 2,
    countUnit: "批",
    secondary: "隔离 1",
    status: "hold",
    statusLabel: "有隔离",
    metricValue: "1",
    metricLabel: "隔离批次数",
    pending: 1,
    isHoldPath: true,
    isProblemSource: false,
    summary: "1 批放行入熟豆仓，1 批隔离待处置。",
    relatedLots: [
      { code: "GBL-261110-YRG", note: "隔离 · 水分超标", hold: true },
      { code: "RL-261114-01", note: "已放行熟豆" },
    ],
  },
  {
    id: "roasted",
    label: "熟豆库存",
    href: "/commerce/trace",
    count: 1,
    countUnit: "批",
    secondary: "42.0 kg",
    status: "pass",
    statusLabel: "可发",
    metricValue: "42",
    metricLabel: "可发货 kg",
    pending: 0,
    isHoldPath: false,
    isProblemSource: false,
    summary: "可发货熟豆 42 kg，无预留冲突。",
    relatedLots: [{ code: "RL-261114-01", note: "中烘 · 可发" }],
  },
  {
    id: "ship",
    label: "出库",
    href: "/commerce/shipments",
    count: 0,
    countUnit: "单",
    secondary: "待发 1",
    status: "warn",
    statusLabel: "待发",
    metricValue: "0",
    metricLabel: "今日已发 kg",
    pending: 1,
    isHoldPath: false,
    isProblemSource: false,
    summary: "1 张出库单待拣货，尚未发运。",
    relatedLots: [{ code: "SH-261115-01", note: "草稿 · 待拣货" }],
  },
  {
    id: "quarantine",
    label: "隔离仓",
    href: "/inventory",
    count: 1,
    countUnit: "批",
    secondary: "24.0 kg",
    status: "hold",
    statusLabel: "隔离中",
    metricValue: "24",
    metricLabel: "隔离重量 kg",
    pending: 1,
    isHoldPath: true,
    isProblemSource: false,
    exceptionLine: "异常批次 GBL-261110-YRG · 水分偏高 · 待复检",
    summary:
      "复测不过批次入隔离。原因：水分偏高。可沿红色路径追溯至问题源头生豆批。",
    relatedLots: [
      {
        code: "GBL-261110-YRG",
        note: "隔离原因：水分 12.8%（上限 12.0%）",
        hold: true,
      },
    ],
  },
];

export const FLOW_EDGES: FlowEdgeDemo[] = [
  {
    id: "e-intake-qc",
    source: "intake",
    target: "qc",
    kg: 186,
    rateLabel: "检 100%",
    kind: "main",
  },
  {
    id: "e-qc-plan",
    source: "qc",
    target: "plan",
    kg: 162,
    rateLabel: "合格 87%",
    kind: "main",
  },
  {
    id: "e-qc-quarantine",
    source: "qc",
    target: "quarantine",
    kg: 24,
    rateLabel: "复测不过",
    kind: "hold",
  },
  {
    id: "e-plan-roast",
    source: "plan",
    target: "roast",
    kg: 120,
    rateLabel: "领料",
    kind: "main",
  },
  {
    id: "e-roast-cupping",
    source: "roast",
    target: "cupping",
    kg: 108,
    rateLabel: "出豆 96%",
    kind: "main",
  },
  {
    id: "e-cupping-release",
    source: "cupping",
    target: "release",
    kg: 96,
    rateLabel: "通过 89%",
    kind: "main",
  },
  {
    id: "e-cupping-roast",
    source: "cupping",
    target: "roast",
    kg: 12,
    rateLabel: "退回重焙",
    kind: "return",
  },
  {
    id: "e-release-roasted",
    source: "release",
    target: "roasted",
    kg: 96,
    rateLabel: "放行",
    kind: "main",
  },
  {
    id: "e-release-quarantine",
    source: "release",
    target: "quarantine",
    kg: 0,
    rateLabel: "隔离处置",
    kind: "hold",
  },
  {
    id: "e-roasted-ship",
    source: "roasted",
    target: "ship",
    kg: 0,
    rateLabel: "待发",
    kind: "main",
  },
];

export const FLOW_TIMELINE: FlowTimelinePoint[] = [
  { day: "11/09", kg: 48, holdKg: 0 },
  { day: "11/10", kg: 62, holdKg: 0 },
  { day: "11/11", kg: 55, holdKg: 0 },
  { day: "11/12", kg: 71, holdKg: 8 },
  { day: "11/13", kg: 58, holdKg: 0 },
  { day: "11/14", kg: 66, holdKg: 24 },
  { day: "11/15", kg: 42, holdKg: 0 },
];

export function getFlowStage(id: string): FlowStageNode | undefined {
  return FLOW_STAGES.find((s) => s.id === id);
}
