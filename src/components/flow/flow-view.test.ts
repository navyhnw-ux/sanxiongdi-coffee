import { describe, expect, it } from "vitest";
import { DEFAULT_FLOW_VIEW, FLOW_VIEWS } from "@/components/flow/flow-view";

describe("flow view switch", () => {
  it("defaults to topology and lists the existing step view", () => {
    expect(DEFAULT_FLOW_VIEW).toBe("topology");
    expect(FLOW_VIEWS.map((view) => view.id)).toEqual(["topology", "steps"]);
    expect(FLOW_VIEWS.map((view) => view.label)).toEqual([
      "拓扑图",
      "步骤列表",
    ]);
  });
});
