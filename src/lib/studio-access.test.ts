import { describe, expect, it } from "vitest";
import {
  pickDataOwnerId,
  pickExistingColumns,
  shouldPushAfterRequest,
  stampStudioIdOnRows,
} from "./studio-access";

describe("studio-access / pickDataOwnerId", () => {
  it("优先取 active owner 的 user_id", () => {
    expect(
      pickDataOwnerId(
        [
          { user_id: "u-viewer", role: "viewer", status: "active" },
          { user_id: "u-owner", role: "owner", status: "active" },
        ],
        "created-by",
      ),
    ).toBe("u-owner");
  });

  it("无 active owner 时回退 created_by", () => {
    expect(
      pickDataOwnerId(
        [{ user_id: "u-roaster", role: "roaster", status: "active" }],
        "created-by",
      ),
    ).toBe("created-by");
  });

  it("既无 owner 也无 created_by 时抛错", () => {
    expect(() => pickDataOwnerId([], null)).toThrow(/缺少老板/);
  });
});

describe("studio-access / shouldPushAfterRequest（读路径不得整库 push）", () => {
  it("write=false 时任何角色都不 push", () => {
    expect(shouldPushAfterRequest({ write: false, role: "owner" })).toBe(false);
    expect(shouldPushAfterRequest({ write: false, role: "viewer" })).toBe(false);
  });

  it("write=true 时 viewer 不 push，可写角色才 push", () => {
    expect(shouldPushAfterRequest({ write: true, role: "viewer" })).toBe(false);
    expect(shouldPushAfterRequest({ write: true, role: "roaster" })).toBe(true);
    expect(shouldPushAfterRequest({ write: true, role: "manager" })).toBe(true);
    expect(shouldPushAfterRequest({ write: true, role: "owner" })).toBe(true);
  });
});

describe("studio-access / stamp + column filter", () => {
  it("stampStudioIdOnRows 覆盖每一行 studio_id", () => {
    const rows = stampStudioIdOnRows([{ id: "1", owner_id: "o" }], "studio-9");
    expect(rows[0]).toEqual({
      id: "1",
      owner_id: "o",
      studio_id: "studio-9",
    });
  });

  it("pickExistingColumns 丢弃 SQLite 没有的列（如 studio_id）", () => {
    const filtered = pickExistingColumns(
      { id: "1", owner_id: "o", studio_id: "s" },
      new Set(["id", "owner_id"]),
    );
    expect(filtered).toEqual({ id: "1", owner_id: "o" });
    expect(filtered).not.toHaveProperty("studio_id");
  });
});
