import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  authenticateStaff: vi.fn(), staffStudio: vi.fn(), staffWorkspaces: vi.fn(),
  readGreen: vi.fn(), readRoasted: vi.fn(), readRecipes: vi.fn(), readVersion: vi.fn(),
  planVersion: vi.fn(), readReceipts: vi.fn(), rpc: vi.fn(), capability: vi.fn(),
  from: vi.fn(), dataOwner: vi.fn(), signIn: vi.fn(),
}));
vi.mock("@/lib/mp-staff/auth", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/mp-staff/auth")>();
  return { ...actual, authenticateStaff: fake.authenticateStaff, staffStudio: fake.staffStudio,
    staffWorkspaces: fake.staffWorkspaces, staffDataOwner: fake.dataOwner,
    staffClient: () => ({ auth: { signInWithPassword: fake.signIn } }) };
});
vi.mock("@/lib/mp-staff/data", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/mp-staff/data")>();
  return { ...actual, readGreen: fake.readGreen, readRoasted: fake.readRoasted,
    readRecipes: fake.readRecipes, readVersion: fake.readVersion, planVersion: fake.planVersion,
    readReceipts: fake.readReceipts };
});
vi.mock("@/lib/inventory-rpc-client", () => ({ invokeInventoryRpc: fake.rpc }));
vi.mock("@/lib/studio-membership", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/studio-membership")>(),
  assertStudioCapability: fake.capability,
}));

import { GET, POST } from "./route";
import { POST as authPost } from "./auth/route";
import { bearer, StaffError } from "@/lib/mp-staff/auth";
import { greenBalance, planBasis } from "@/lib/mp-staff/data";

const studioId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000002";
const documentId = "00000000-0000-4000-8000-000000000003";
const url = "https://staging.example/api/mp/staff/v1";
const client = { from: fake.from };
const req = (resource: string, id = studioId) => new Request(`${url}?resource=${resource}&studioId=${id}`);
const post = (body: Record<string, unknown>) => new Request(url, { method: "POST", body: JSON.stringify(body) });

beforeEach(() => {
  vi.resetAllMocks();
  fake.authenticateStaff.mockResolvedValue({ client, user: { id: "employee" } });
  fake.staffStudio.mockResolvedValue({ id: studioId, role: "manager", name: "测试工作室", canWrite: true, canReadRecipes: true });
  fake.dataOwner.mockResolvedValue("owner");
});

describe("staff API separation and permissions", () => {
  it("rejects consumer token and missing token before an employee data query", async () => {
    for (const token of ["", "Bearer mps_customer", "Bearer mpr_refresh"]) {
      expect(() => bearer(new Request(url, { headers: { authorization: token } }))).toThrow(StaffError);
    }
    fake.authenticateStaff.mockRejectedValue(new StaffError("UNAUTHENTICATED", "请登录", 401));
    expect((await GET(req("green"))).status).toBe(401);
    expect(fake.staffStudio).not.toHaveBeenCalled();
    expect(fake.readGreen).not.toHaveBeenCalled();
  });
  it("refuses a foreign or revoked workspace before any data query", async () => {
    fake.staffStudio.mockRejectedValue(new StaffError("FORBIDDEN", "不是成员", 403));
    expect((await GET(req("green", otherId))).status).toBe(403);
    expect(fake.staffStudio).toHaveBeenCalledWith(client, "employee", otherId);
    expect(fake.readGreen).not.toHaveBeenCalled();
  });
  it("permits scoped stock reads with no cache", async () => {
    fake.readGreen.mockResolvedValue([{ id: "lot" }]);
    const response = await GET(req("green"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(fake.readGreen).toHaveBeenCalledWith(client, studioId);
    expect((await response.json()).value.context.studioId).toBe(studioId);
  });
  it("viewer never receives recipe summaries, versions or weighing plans", async () => {
    fake.staffStudio.mockResolvedValue({ id: studioId, role: "viewer", canWrite: false, canReadRecipes: false });
    expect((await GET(req("recipes"))).status).toBe(403);
    expect((await GET(req("version"))).status).toBe(403);
    expect((await POST(post({ action: "plan", studioId, versionId: documentId, grams: 500 }))).status).toBe(403);
    expect(fake.readRecipes).not.toHaveBeenCalled();
    expect(fake.readVersion).not.toHaveBeenCalled();
    expect(fake.planVersion).not.toHaveBeenCalled();
  });
  it("blocks a restricted roster or expired entitlement from posting", async () => {
    fake.staffStudio.mockResolvedValue({ id: studioId, role: "manager", canWrite: false, canReadRecipes: true });
    expect((await POST(post({ action: "postReceipt", studioId, documentId }))).status).toBe(403);
    expect(fake.from).not.toHaveBeenCalled();
    expect(fake.rpc).not.toHaveBeenCalled();
  });
  it("returns already-posted receipt without a second mutation", async () => {
    const chain = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { id: documentId, document_type: "goods_receipt", status: "posted" }, error: null }) };
    fake.from.mockReturnValue(chain);
    const response = await POST(post({ action: "postReceipt", studioId, documentId }));
    expect(response.status).toBe(200);
    expect((await response.json()).value.alreadyPosted).toBe(true);
    expect(chain.eq).toHaveBeenCalledWith("studio_id", studioId);
    expect(fake.rpc).not.toHaveBeenCalled();
  });
  it("posts a scoped nonempty draft with a stable operation key and confirms final status", async () => {
    const document = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn()
        .mockResolvedValueOnce({ data: { id: documentId, document_type: "goods_receipt", status: "draft" }, error: null })
        .mockResolvedValueOnce({ data: { status: "posted" }, error: null }) };
    const lineMatch = { eq: vi.fn().mockResolvedValue({ count: 1, error: null }) };
    const lineQuery = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnValue(lineMatch) };
    fake.from.mockImplementation(table => table === "inventory_documents" ? document : lineQuery);
    fake.rpc.mockResolvedValue({ ok: true, value: { ok: true } });
    const response = await POST(post({ action: "postReceipt", studioId, documentId }));
    expect(response.status).toBe(200);
    expect((await response.json()).value.posted).toBe(true);
    expect(fake.rpc).toHaveBeenCalledWith(client, studioId, "post_goods_receipt", {
      ownerId: "owner", documentId, idempotencyKey: `mp-staff-receipt:${documentId}`,
    });
  });
  it("never returns auth password errors as a raw upstream error", async () => {
    fake.signIn.mockResolvedValue({ data: {}, error: { status: 400, code: "email_not_confirmed", message: "private details" } });
    const response = await authPost(post({ action: "login", email: "test@example.org", password: "synthetic" }));
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("EMAIL_UNVERIFIED");
  });
  it("computes available green stock and disallows mixing grams with packaging count", () => {
    expect(greenBalance({ on_hand_grams: 1000, released_qty: 700, reserved_qty: 200,
      pending_qty: 300, quarantined_qty: 0, rejected_qty: 0 }).available).toBe(500);
    expect(planBasis("pre_roast_blend", ["green_lot"])).toBe("生豆");
    expect(planBasis("post_roast_blend", ["roasted_lot"])).toBe("熟豆");
    expect(() => planBasis("pre_roast_blend", ["green_lot", "roasted_lot"])).toThrow(StaffError);
    expect(() => planBasis("packaging_bom", ["component_sku"])).toThrow(StaffError);
  });
});
