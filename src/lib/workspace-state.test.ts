import { describe, expect, it } from "vitest";
import { workspaceState } from "./workspace-state";

describe("workspace state", () => {
  it.each([
    [{ active: false, previous: false, count: 0 }, "no_membership"],
    [{ active: false, previous: false, count: 1 }, "selection_required"],
    [{ active: false, previous: false, count: 2 }, "selection_required"],
    [{ active: true, previous: true, count: 2 }, "active_studio"],
    [{ active: false, previous: true, count: 0 }, "membership_revoked"],
    [{ active: false, previous: true, count: 2 }, "membership_revoked"],
    [{ active: false, previous: true, count: null }, "query_failed"],
  ] as const)("resolves %o to %s", (input, expected) => expect(workspaceState(input)).toBe(expected));
});
