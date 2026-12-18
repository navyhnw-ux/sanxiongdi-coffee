import { describe, expect, it, vi } from "vitest";
import { WorkbenchStudioPicker } from "@/components/workbench/workbench-studio-picker";
import { ForbiddenError, withStudioDb } from "@/db/runtime";
import WorkbenchPage from "./page";

vi.mock("@/db/runtime", () => {
  class ForbiddenError extends Error {}
  return {
    ForbiddenError,
    StudioContextQueryError: class StudioContextQueryError extends Error {},
    isForbidden: (error: unknown) => error instanceof ForbiddenError,
    isUnauthorized: () => false,
    withStudioDb: vi.fn(),
  };
});

describe("workbench studio selection", () => {
  it("renders the studio picker when the active studio is missing", async () => {
    vi.mocked(withStudioDb).mockRejectedValueOnce(new ForbiddenError("请先选择当前工作室"));

    expect((await WorkbenchPage()).type).toBe(WorkbenchStudioPicker);
  });

  it("propagates unexpected data errors", async () => {
    const error = new Error("数据库不可用");
    vi.mocked(withStudioDb).mockRejectedValueOnce(error);

    await expect(WorkbenchPage()).rejects.toBe(error);
  });
});
