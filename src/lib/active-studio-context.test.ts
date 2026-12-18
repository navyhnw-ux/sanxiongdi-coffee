import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { readStudioMembership } from "./active-studio-context";

describe("readStudioMembership", () => {
  it.each(["ledger-owner", null])("passes the stored ledger owner to callers (%s)", async (owner) => {
    const query = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: {
          studio_id: "studio-a",
          role: "manager",
          studios: { name: "QA", created_by: "creator", data_owner_id: owner },
        },
        error: null,
      }),
    };
    const supabase = { from: vi.fn().mockReturnValue(query) } as unknown as SupabaseClient;

    const result = await readStudioMembership(supabase, "operator", "studio-a");

    expect(result).toEqual({
      ok: true,
      studioId: "studio-a",
      role: "manager",
      studioName: "QA",
      createdBy: "creator",
      ...(owner ? { dataOwnerId: owner } : {}),
    });
    expect(query.eq.mock.calls).toEqual([
      ["user_id", "operator"],
      ["studio_id", "studio-a"],
      ["status", "active"],
    ]);
  });
});
