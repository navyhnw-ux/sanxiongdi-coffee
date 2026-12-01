export const FLOW_VIEWS = [
  { id: "topology", label: "拓扑图" },
  { id: "steps", label: "步骤列表" },
] as const;

export type FlowCanvasView = (typeof FLOW_VIEWS)[number]["id"];

/** 桌面默认仍是拓扑图；步骤列表复用现有移动步骤，不另做第三种视图。 */
export const DEFAULT_FLOW_VIEW: FlowCanvasView = "topology";
