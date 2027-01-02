import { beforeEach, describe, expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  authenticateStaff: vi.fn(), staffStudio: vi.fn(), staffWorkspaces: vi.fn(),
  readBulkGrams: vi.fn(), readGreen: vi.fn(), readRoasted: vi.fn(), readRecipes: vi.fn(), readVersion: vi.fn(),
  planVersion: vi.fn(), readReceipts: vi.fn(), rpc: vi.fn(), capability: vi.fn(),
  from: vi.fn(), dbRpc: vi.fn(), dataOwner: vi.fn(), signInWithOtp: vi.fn(), signIn: vi.fn(), signUp: vi.fn(), verifyOtp: vi.fn(), resend: vi.fn(), signOut: vi.fn(), resetPassword: vi.fn(),
  receiptOptions: vi.fn(), roastTasks: vi.fn(), production: vi.fn(),
}));
vi.mock("@/lib/mp-staff/auth", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/mp-staff/auth")>();
  return { ...actual, authenticateStaff: fake.authenticateStaff, staffStudio: fake.staffStudio,
    staffWorkspaces: fake.staffWorkspaces, staffDataOwner: fake.dataOwner,
    staffClient: () => ({ auth: { signInWithOtp: fake.signInWithOtp, signInWithPassword: fake.signIn, signUp: fake.signUp, verifyOtp: fake.verifyOtp, resend: fake.resend, signOut: fake.signOut, resetPasswordForEmail: fake.resetPassword } }) };
});
vi.mock("@/lib/mp-staff/data", async importOriginal => {
  const actual = await importOriginal<typeof import("@/lib/mp-staff/data")>();
  return { ...actual, readBulkGrams: fake.readBulkGrams, readGreen: fake.readGreen, readRoasted: fake.readRoasted,
    readRecipes: fake.readRecipes, readVersion: fake.readVersion, planVersion: fake.planVersion,
    readReceipts: fake.readReceipts, readReceiptOptions: fake.receiptOptions, readRoastTasks: fake.roastTasks, readProductionWorkspace: fake.production };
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
const client = { from: fake.from, rpc: fake.dbRpc };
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

describe("staff signup, OTP, invitations and transactional writes", () => {
  const email = "new-staff@example.org";
  it("registers the same email identity, uses the trusted Web verification route and returns no session", async () => {
    fake.signUp.mockResolvedValue({ data: { session: null }, error: null });
    const response = await authPost(post({ action: "register", email, password: "synthetic-long-password", redirect: "https://evil.example" }));
    expect(response.status).toBe(200);
    expect((await response.json()).value).toEqual({ verificationRequired: true });
    expect(fake.signUp).toHaveBeenCalledWith({ email, password: "synthetic-long-password", options: { emailRedirectTo: expect.stringContaining("/auth/verify?next=") } });
    expect(fake.signUp.mock.calls[0][0].options.emailRedirectTo).not.toContain("evil.example");
  });
  it("weak password and malformed OTP never reach provider verification", async () => {
    expect((await authPost(post({ action: "register", email, password: "short" }))).status).toBe(400);
    expect((await authPost(post({ action: "verify", email, otp: "abc123" }))).status).toBe(400);
    expect(fake.signUp).not.toHaveBeenCalled();
    expect(fake.verifyOtp).not.toHaveBeenCalled();
  });
  it("expired OTP is recoverable without issuing any session", async () => {
    fake.verifyOtp.mockResolvedValue({ data: {}, error: { code: "otp_expired", status: 403 } });
    const response = await authPost(post({ action: "verify", email, otp: "123456" }));
    expect(response.status).toBe(400);
    expect((await response.json()).error.message).toContain("最新验证码");
    expect(fake.verifyOtp).toHaveBeenCalledWith({ email, token: "123456", type: "email" });
  });
  it("verified OTP uses the same session format as Web identity", async () => {
    fake.verifyOtp.mockResolvedValue({ data: { session: { user: { email, email_confirmed_at: "2026-01-01" }, access_token: "synthetic", refresh_token: "synthetic-refresh", expires_at: 2000000000 } }, error: null });
    const response = await authPost(post({ action: "verify", email, otp: "123456" }));
    expect(response.status).toBe(200);
    expect((await response.json()).value.email).toBe(email);
  });
  it("resends signup OTP without revealing whether an email exists", async () => {
    fake.resend.mockResolvedValue({ error: { code: "user_not_found", status: 422 } });
    const response = await authPost(post({ action: "resend", email }));
    expect(response.status).toBe(200);
    expect((await response.json()).value).toEqual({ verificationRequired: true });
  });
  it("accepts only the logged-in email through canonical invitation RPC; mismatched email fails", async () => {
    const invite = "x".repeat(43);
    fake.dbRpc.mockResolvedValue({ data: { ok: true, studioId, role: "manager" }, error: null });
    const response = await POST(post({ action: "acceptInvite", invite: "https://staging.example/invite/accept?token=" + invite, role: "owner" }));
    expect(response.status).toBe(200);
    expect((await response.json()).value.role).toBe("manager");
    expect(fake.dbRpc).toHaveBeenCalledWith("accept_studio_invite", { p_token_hash: expect.stringMatching(/^[a-f0-9]{64}$/) });
    expect(fake.staffStudio).not.toHaveBeenCalled();
    fake.dbRpc.mockResolvedValue({ data: null, error: { message: "EMAIL_MISMATCH" } });
    expect((await POST(post({ action: "acceptInvite", invite }))).status).toBe(403);
  });
  it("does not accept links from other sites", async () => {
    expect((await POST(post({ action: "acceptInvite", invite: "https://evil.example/invite/accept?token=" + "x".repeat(43) }))).status).toBe(400);
    expect(fake.dbRpc).not.toHaveBeenCalled();
  });
  it("self signup submits the existing approval workflow, not an owner grant", async () => {
    fake.dbRpc.mockResolvedValue({ data: { status: "pending" }, error: null });
    const response = await POST(post({ action: "applyStudio", requestId: documentId, name: "测试工作室", details: "测试" }));
    expect(response.status).toBe(200);
    expect(fake.dbRpc).toHaveBeenCalledWith("studio_application_submit_v3", { p_request_id: documentId, p_name: "测试工作室", p_details: "测试" });
    expect(fake.staffStudio).not.toHaveBeenCalled();
  });
  it("new receipt writes only via scoped atomic RPC and ignores injected owner", async () => {
    fake.rpc.mockResolvedValue({ ok: true, value: { ok: true, documentId, posted: true } });
    const lines = [{ greenBeanLotId: "lot-id", locationId: "location-id", quantityGrams: 1000, qualityStatus: "pending" }];
    const response = await POST(post({ action: "createReceipt", studioId, idempotencyKey: "receipt-key-123", lines, ownerId:"foreign" }));
    expect(response.status).toBe(200);
    expect(fake.rpc).toHaveBeenCalledWith(client, studioId, "create_goods_receipt", { action: "draft_and_post", idempotencyKey: "receipt-key-123", notes:undefined, lines });
  });
  it("rejects duplicate or malformed weighing lines and reports stock shortage", async () => {
    const payload = {action:"issueRoastBatch",studioId,batchId:"batch-id",idempotencyKey:"issue-key-123",expectedLines:[{id:"line-1",grams:500}]};
    expect((await POST(post({...payload,expectedLines:[{id:"line-1",grams:500},{id:"line-1",grams:500}]}))).status).toBe(400);
    fake.rpc.mockResolvedValue({ok:false,error:{code:"INSUFFICIENT_STOCK"}});
    expect((await POST(post(payload))).status).toBe(409);
    fake.rpc.mockResolvedValue({ok:true,value:{ok:true,batchId:"batch-id",status:"ready"}});
    expect((await POST(post(payload))).status).toBe(200);
    expect(fake.rpc).toHaveBeenCalledWith(client,studioId,"issue_roast_batch",{batchId:"batch-id",idempotencyKey:"issue-key-123",expectedLines:payload.expectedLines});
  });
  it("viewer cannot create receipts, issue material or access roast recipes", async () => {
    fake.staffStudio.mockResolvedValue({id:studioId,role:"viewer",name:"Viewer",canWrite:false,canReadRecipes:false});
    for (const action of ["createReceipt","issueRoastBatch"]) expect((await POST(post({action,studioId,idempotencyKey:"test-key-123"}))).status).toBe(403);
    expect((await GET(req("roastTasks"))).status).toBe(403);
    expect((await GET(req("receiptOptions"))).status).toBe(403);
    expect(fake.rpc).not.toHaveBeenCalled();
  });
});

describe("staff production operations", () => {
  it("reads only the selected studio production workspace", async () => {
    fake.production.mockResolvedValue({ tasks: [], recipes: [] });
    const response=await GET(req("production"));
    expect(response.status).toBe(200);
    expect(fake.production).toHaveBeenCalledWith(client,studioId);
    expect((await response.json()).value.context.studioId).toBe(studioId);
  });
  it("forbids viewer reads and writes, even with a supplied owner", async () => {
    fake.staffStudio.mockResolvedValue({id:studioId,role:"viewer",canWrite:false,canReadRecipes:false});
    expect((await GET(req("production"))).status).toBe(403);
    expect((await POST(post({action:"production",studioId,operation:"finishRoast",ownerId:"foreign",idempotencyKey:"production-123"}))).status).toBe(403);
    expect(fake.production).not.toHaveBeenCalled();expect(fake.rpc).not.toHaveBeenCalled();
  });
  it("requires a known operation and idempotency key, strips injected owner, and returns confirmed result", async () => {
    const payload={action:"production",studioId,ownerId:"foreign",operation:"finishRoast",batchId:"batch-1",actualInputGrams:1000,dropOutputGrams:850,idempotencyKey:"production-123"};
    expect((await POST(post({...payload,operation:"deleteStudio"}))).status).toBe(400);
    expect((await POST(post({...payload,idempotencyKey:"x"}))).status).toBe(400);
    fake.rpc.mockResolvedValue({ok:true,value:{ok:true,status:"completed",batchId:"batch-1"}});
    expect((await POST(post(payload))).status).toBe(200);
    expect(fake.rpc).toHaveBeenCalledWith(client,studioId,"staff_production",{operation:"finishRoast",batchId:"batch-1",actualInputGrams:1000,dropOutputGrams:850,idempotencyKey:"production-123"});
  });
  it("returns rejected or unconfirmed writes without pretending to succeed", async () => {
    const payload={action:"production",studioId,operation:"package",idempotencyKey:"production-123"};
    fake.rpc.mockResolvedValue({ok:false,error:{code:"INSUFFICIENT_STOCK"}});
    expect((await POST(post(payload))).status).toBe(409);
    fake.rpc.mockResolvedValue({ok:true,value:{ok:false}});
    expect((await POST(post(payload))).status).toBe(503);
  });
});

it("collects stock overview under one live staff and membership check", async () => {
  fake.readGreen.mockResolvedValue([]);
  fake.readBulkGrams.mockResolvedValue(1200);
  const res = await GET(req("green&summary=1"));
  expect((await res.json()).value.bulkGrams).toBe(1200);
  expect(fake.authenticateStaff).toHaveBeenCalledTimes(1);
  expect(fake.staffStudio).toHaveBeenCalledTimes(1);
  expect(fake.readBulkGrams).toHaveBeenCalledWith(client, studioId);
  expect(fake.readRoasted).not.toHaveBeenCalled();
  fake.readBulkGrams.mockRejectedValue(new StaffError("QUERY_FAILED", "retry", 503));
  expect((await (await GET(req("green&summary=1"))).json()).value.bulkGrams).toBeNull();
});
it("does not create accounts when sending an employee sign-in OTP", async () => {
  fake.signInWithOtp.mockResolvedValue({error:null});
  const res = await authPost(post({action:"loginOtp",email:" EMP@example.org "}));
  expect((await res.json()).value).toEqual({verificationRequired:true});
  expect(fake.signInWithOtp).toHaveBeenCalledWith({email:"emp@example.org",
    options:{shouldCreateUser:false,emailRedirectTo:"https://staging.example/auth/verify?next=%2F"}});
  expect(fake.signUp).not.toHaveBeenCalled();
});
