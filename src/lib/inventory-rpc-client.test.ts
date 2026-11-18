import { describe, expect, it, vi } from "vitest";
import { invokeInventoryRpc } from "./inventory-rpc-client";
import { shouldUsePostgresRpc } from "@/domain/inventory-rpc";

describe("inventory-rpc-client", () => {
  it("云端应走 Postgres RPC 裁决", () => {
    expect(shouldUsePostgresRpc({ supabaseConfigured: true })).toBe(true);
  });

  it("RPC 错误映射为业务可读 code", async () => {
    const supabase = {
      rpc: vi.fn().mockResolvedValue({
        data: null,
        error: { message: "QUALITY_BLOCKED: lot pending" },
      }),
    };
    const result = await invokeInventoryRpc(
      supabase as never,
      "studio-1",
      "post_blend",
      { ownerId: "o1" },
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("QUALITY_BLOCKED");
    }
  });

  it("RPC 成功返回 ok 载荷", async () => {
    const supabase = {
      rpc: vi.fn().mockResolvedValue({
        data: { ok: true, documentId: "d1" },
        error: null,
      }),
    };
    const result = await invokeInventoryRpc(
      supabase as never,
      "studio-1",
      "roast_issue",
      { ownerId: "o1", quantityGrams: 100 },
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.documentId).toBe("d1");
    }
    expect(supabase.rpc).toHaveBeenCalledWith("r82_roast_issue", {
      p_studio_id: "studio-1",
      p_payload: { ownerId: "o1", quantityGrams: 100 },
    });
  });
});
