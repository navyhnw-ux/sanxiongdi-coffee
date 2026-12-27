import { authenticateStaff, StaffError, staffFailure, staffOk, staffStudio, staffWorkspaces, staffDataOwner } from "@/lib/mp-staff/auth";
import { readGreen, readRoasted, readRecipes, readVersion, planVersion, readReceipts } from "@/lib/mp-staff/data";
import { parseActiveStudioId } from "@/lib/active-studio";
import { invokeInventoryRpc } from "@/lib/inventory-rpc-client";
import { assertStudioCapability } from "@/lib/studio-membership";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function recipeAccess(studio: Awaited<ReturnType<typeof staffStudio>>) {
  if (!studio.canReadRecipes) throw new StaffError("FORBIDDEN", "当前角色无权查看配方。", 403);
}
function identifier(value: unknown) {
  const id = typeof value === "string" ? parseActiveStudioId(value) : null;
  if (!id) throw new StaffError("INVALID_INPUT", "记录标识无效。", 400);
  return id;
}

export async function GET(request: Request) {
  try {
    const { client, user } = await authenticateStaff(request);
    const q = new URL(request.url).searchParams;
    const resource = q.get("resource");
    if (resource === "workspaces") return staffOk(await staffWorkspaces(client, user.id));
    const studio = await staffStudio(client, user.id, q.get("studioId"));
    const context = { studioId: studio.id, role: studio.role, name: studio.name, canReadRecipes: studio.canReadRecipes, canWrite: studio.canWrite };
    if (resource === "context") return staffOk(context);
    if (resource === "green") return staffOk({ context, items: await readGreen(client, studio.id) });
    if (resource === "roasted") return staffOk({ context, items: await readRoasted(client, studio.id) });
    if (resource === "receipts") return staffOk({ context, items: await readReceipts(client, studio.id) });
    if (resource === "recipes") {
      recipeAccess(studio);
      return staffOk({ context, items: await readRecipes(client, studio.id) });
    }
    if (resource === "version") {
      recipeAccess(studio);
      return staffOk({ context, items: await readVersion(client, studio.id, identifier(q.get("versionId"))) });
    }
    throw new StaffError("INVALID_INPUT", "未支持的工作台功能。", 400);
  } catch (error) {
    return staffFailure(error);
  }
}

export async function POST(request: Request) {
  try {
    const { client, user } = await authenticateStaff(request);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body) throw new StaffError("INVALID_INPUT", "请求无效。", 400);
    const studio = await staffStudio(client, user.id, typeof body.studioId === "string" ? body.studioId : null);
    if (body.action === "plan") {
      recipeAccess(studio);
      if (typeof body.grams !== "number") throw new StaffError("INVALID_INPUT", "克数无效。", 400);
      return staffOk(await planVersion(client, studio.id, identifier(body.versionId), body.grams));
    }
    if (body.action === "postReceipt") {
      if (!studio.canWrite) throw new StaffError("FORBIDDEN", "当前角色或套餐不可过账。", 403);
      const documentId = identifier(body.documentId);
      await assertStudioCapability(client, studio.id, "coreWrite");
      const { data, error } = await client.from("inventory_documents")
        .select("id,status,document_type").eq("studio_id", studio.id).eq("id", documentId).maybeSingle();
      if (error) throw new StaffError("QUERY_FAILED", "暂时无法确认单据状态。", 503);
      if (!data || data.document_type !== "goods_receipt") throw new StaffError("NOT_FOUND", "入库单不存在。", 404);
      if (data.status === "posted") return staffOk({ documentId, posted: true, alreadyPosted: true });
      if (data.status !== "draft") throw new StaffError("CONFLICT", "入库单状态已变化，请刷新。", 409);
      const lines = await client.from("inventory_document_lines").select("id", { count: "exact", head: true })
        .eq("studio_id", studio.id).eq("document_id", documentId);
      if (lines.error || lines.count === null) throw new StaffError("QUERY_FAILED", "无法确认入库明细。", 503);
      if (lines.count <= 0) throw new StaffError("INVALID_INPUT", "入库单没有明细，请在 Web 核对。", 422);
      const ownerId = await staffDataOwner(client, studio);
      // The same canonical PostgreSQL mutation as Web/iPad. A repeat for this
      // document uses the same operation key; never edit the balances directly.
      const result = await invokeInventoryRpc(client, studio.id, "post_goods_receipt", {
        ownerId, documentId, idempotencyKey: `mp-staff-receipt:${documentId}`,
      });
      if (!result.ok) {
        const code = result.error.code;
        if (code === "FORBIDDEN" || code === "ENTITLEMENT_REQUIRED") throw new StaffError(code, "当前权限不能过账。", 403);
        if (code === "NOT_FOUND") throw new StaffError(code, "找不到单据，请刷新。", 404);
        if (code === "CONFLICT") throw new StaffError(code, "单据状态变更，请刷新核对。", 409);
        if (code === "INVALID_INPUT" || code === "QUALITY_BLOCKED") throw new StaffError(code, "单据内容或质量状态不允许过账，请在 Web 核对。", 422);
        throw new StaffError("POST_UNCONFIRMED", "未能确认过账结果。请刷新核对，勿重复创建单据。", 503);
      }
      // Do not infer successful posting from a transport success alone.
      const check = await client.from("inventory_documents").select("status")
        .eq("studio_id", studio.id).eq("id", documentId).maybeSingle();
      if (check.error || check.data?.status !== "posted") throw new StaffError("POST_UNCONFIRMED", "请刷新核对单据状态。", 503);
      return staffOk({ documentId, posted: true, alreadyPosted: false });
    }
    throw new StaffError("INVALID_INPUT", "不支持此操作。", 400);
  } catch (error) {
    return staffFailure(error);
  }
}
