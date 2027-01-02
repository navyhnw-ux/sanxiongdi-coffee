import { authenticateStaff, StaffError, staffFailure, staffOk, staffStudio, staffWorkspaces, staffDataOwner } from "@/lib/mp-staff/auth";
import { readBulkGrams, readGreen, readRoasted, readRecipes, readVersion, planVersion, readReceipts, readReceiptOptions, readRoastTasks, readProductionWorkspace } from "@/lib/mp-staff/data";
import { hashInviteToken } from "@/lib/invite-token";
import { readRetainedAcceptRole } from "@/lib/h1-member-compat";
import { loginInviteDestination } from "@/lib/login-flow";
import { parseActiveStudioId } from "@/lib/active-studio";
import { invokeInventoryRpc } from "@/lib/inventory-rpc-client";
import { assertStudioCapability } from "@/lib/studio-membership";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function recipeAccess(studio: Awaited<ReturnType<typeof staffStudio>>) {
  if (!studio.canReadRecipes) throw new StaffError("FORBIDDEN", "当前角色无权查看配方。", 403);
}
function identifier(value: unknown) {
  const id = typeof value === "string" && /^[A-Za-z0-9_.:-]{1,128}$/.test(value) ? value : null;
  if (!id) throw new StaffError("INVALID_INPUT", "记录标识无效。", 400);
  return id;
}

export async function GET(request: Request) {
  try {
    const { client, user } = await authenticateStaff(request);
    const q = new URL(request.url).searchParams;
    const resource = q.get("resource");
    if (resource === "workspaces") return staffOk(await staffWorkspaces(client, user.id));
    if (resource === "applications") {
      const { data, error } = await client.rpc("studio_applications_v3");
      if (error || !Array.isArray(data)) throw new StaffError("APPLICATION_UNAVAILABLE", "暂时无法读取工作室申请。", 503);
      return staffOk(data);
    }
    const studio = await staffStudio(client, user.id, q.get("studioId"));
    const context = { studioId: studio.id, role: studio.role, name: studio.name, canReadRecipes: studio.canReadRecipes, canWrite: studio.canWrite };
    if (resource === "context") return staffOk(context);
    if (resource === "green" && q.get("summary") === "1") {
      const [items, bulkGrams] = await Promise.all([
        readGreen(client, studio.id),
        readBulkGrams(client, studio.id).catch((cause: unknown) => {
          if (cause instanceof StaffError && cause.status === 503) return null;
          throw cause;
        }),
      ]);
      return staffOk({ context, items, bulkGrams });
    }
    if (resource === "green") return staffOk({ context, items: await readGreen(client, studio.id) });
    if (resource === "roasted") return staffOk({ context, items: await readRoasted(client, studio.id) });
    if (resource === "receipts") return staffOk({ context, items: await readReceipts(client, studio.id) });
    if (resource === "receiptOptions") {
      if (!studio.canWrite) throw new StaffError("FORBIDDEN", "当前角色或套餐不可建单。", 403);
      return staffOk({ context, items: await readReceiptOptions(client, studio.id) });
    }
    if (resource === "roastTasks") {
      recipeAccess(studio);
      return staffOk({ context, items: await readRoastTasks(client, studio.id) });
    }
    if (resource === "production") {
      recipeAccess(studio);
      return staffOk({ context, items: await readProductionWorkspace(client, studio.id) });
    }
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
    // Joining and applying happen before selecting a workspace; never grant
    // membership or platform privileges in the BFF itself.
    if (body.action === "acceptInvite") {
      let token = typeof body.invite === "string" ? body.invite.trim() : "";
      if (token.length > 512) throw new StaffError("INVALID_INPUT", "邀请链接无效。", 400);
      if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
        try {
          const url = new URL(token);
          const origin = new URL(request.url).origin;
          if (url.origin !== origin || url.pathname !== "/invite/accept" || url.username || url.password ||
              url.searchParams.getAll("token").length !== 1) throw new Error("INVALID");
          token = url.searchParams.get("token") ?? "";
        } catch { throw new StaffError("INVALID_INPUT", "请粘贴当前 OS 的完整邀请链接。", 400); }
      }
      if (!loginInviteDestination(token)) throw new StaffError("INVALID_INPUT", "邀请链接不完整。", 400);
      const { data, error } = await client.rpc("accept_studio_invite", { p_token_hash: hashInviteToken(token) });
      if (error) {
        const raw = error.message.toUpperCase();
        if (raw.includes("EMAIL_MISMATCH")) throw new StaffError("EMAIL_MISMATCH", "请使用受邀邮箱登录后再接受。", 403);
        if (raw.includes("EXPIRED") || raw.includes("REVOKED") || raw.includes("USED") || raw.includes("NOT_FOUND")) throw new StaffError("INVITE_CLOSED", "邀请已过期、撤销或使用；请刷新工作室或联系邀请人重发。", 409);
        if (raw.includes("MEMBER_LIMIT")) throw new StaffError("MEMBER_LIMIT", "工作室成员额度已满。", 409);
        if (raw.includes("FORBIDDEN") || raw.includes("STUDIO_INACTIVE")) throw new StaffError("FORBIDDEN", "当前账号或工作室无法接受邀请。", 403);
        throw new StaffError("JOIN_UNCONFIRMED", "暂时无法确认加入结果，请刷新工作室。", 503);
      }
      const studioId = typeof data?.studioId === "string" ? parseActiveStudioId(data.studioId) : null;
      const role = readRetainedAcceptRole(data);
      if (!data?.ok || !studioId || !role) throw new StaffError("JOIN_UNCONFIRMED", "暂时无法确认加入结果，请刷新工作室。", 503);
      return staffOk({ studioId, role });
    }
    if (body.action === "applyStudio") {
      const id = typeof body.requestId === "string" ? parseActiveStudioId(body.requestId) : null;
      if (!id) throw new StaffError("INVALID_INPUT", "申请编号无效。", 400);
      const name = typeof body.name === "string" ? body.name.trim() : "";
      const details = typeof body.details === "string" ? body.details.trim() : "";
      if (!name || name.length > 80 || details.length > 2000) throw new StaffError("INVALID_INPUT", "请填写 1–80 字工作室名称；说明最多 2000 字。", 400);
      const { data, error } = await client.rpc("studio_application_submit_v3", { p_request_id: id, p_name: name, p_details: details });
      if (error?.code === "42501") throw new StaffError("FORBIDDEN", "当前账号无法申请工作室。", 403);
      if (error?.code === "22023") throw new StaffError("INVALID_INPUT", "申请内容无效。", 400);
      if (error?.code === "23505" || error?.code === "23514") throw new StaffError("APPLICATION_CONFLICT", "申请状态已变化，请刷新。", 409);
      if (error || !data) throw new StaffError("APPLICATION_UNAVAILABLE", "暂时无法确认申请，请刷新或使用原请求重试。", 503);
      return staffOk({ application: data });
    }
    const studio = await staffStudio(client, user.id, typeof body.studioId === "string" ? body.studioId : null);
    if (body.action === "plan") {
      recipeAccess(studio);
      if (typeof body.grams !== "number") throw new StaffError("INVALID_INPUT", "克数无效。", 400);
      return staffOk(await planVersion(client, studio.id, identifier(body.versionId), body.grams));
    }
    if (body.action === "production") {
      recipeAccess(studio);
      if (!studio.canWrite) throw new StaffError("FORBIDDEN", "当前角色或套餐不可写入。", 403);
      const allowed = ["createGreenLot","createRecipe","createRoast","startRoast","roastEvent","returnRoast","finishRoast","cancelRoast","releaseGreen","cupRoast","releaseFinished","createRecipeVersion","publishRecipeVersion","blend","package"];
      if (typeof body.operation !== "string" || !allowed.includes(body.operation) || typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9._:-]{8,128}$/.test(body.idempotencyKey) || JSON.stringify(body).length > 50000) {
        throw new StaffError("INVALID_INPUT", "生产请求无效。", 400);
      }
      await assertStudioCapability(client, studio.id, "coreWrite");
      const { action: _action, studioId: _studio, ownerId: _owner, ...payload } = body;
      const result = await invokeInventoryRpc(client, studio.id, "staff_production", payload);
      if (!result.ok) {
        const code = result.error.code;
        if (code === "FORBIDDEN" || code === "ENTITLEMENT_REQUIRED") throw new StaffError(code,"当前权限不可执行。",403);
        if (code === "NOT_FOUND") throw new StaffError(code,"找不到工作室记录。",404);
        if (["CONFLICT","INSUFFICIENT_STOCK","QUALITY_BLOCKED"].includes(code)) throw new StaffError(code,"单据、质量或库存状态已变化，请刷新核对。",409);
        if (code === "INVALID_INPUT") throw new StaffError(code,"输入无效或成本资料不完整，请核对实际数据。",422);
        throw new StaffError("WRITE_UNCONFIRMED","未能确认写入，请使用原请求重试。",503);
      }
      if (result.value.ok !== true) throw new StaffError("WRITE_UNCONFIRMED","未能确认写入，请使用原请求重试。",503);
      return staffOk(result.value);
    }
    if (body.action === "createReceipt" || body.action === "issueRoastBatch") {
      if (!studio.canWrite) throw new StaffError("FORBIDDEN", "当前角色或套餐不可写入。", 403);
      if (typeof body.idempotencyKey !== "string" || !/^[A-Za-z0-9._:-]{8,128}$/.test(body.idempotencyKey)) {
        throw new StaffError("INVALID_INPUT", "请求编号无效。", 400);
      }
      await assertStudioCapability(client, studio.id, "coreWrite");
      const key = body.idempotencyKey;
      const receipt = body.action === "createReceipt";
      let payload: Record<string, unknown>;
      if (receipt) {
        if (!Array.isArray(body.lines) || !body.lines.length || body.lines.length > 100 ||
            (body.notes !== undefined && (typeof body.notes !== "string" || body.notes.length > 2000))) {
          throw new StaffError("INVALID_INPUT", "请填写入库明细。", 400);
        }
        const lines = body.lines.map(line => {
          if (!line || typeof line !== "object" || !Number.isSafeInteger(line.quantityGrams) ||
              line.quantityGrams <= 0 || line.quantityGrams > 10000000 ||
              !["pending", "released"].includes(line.qualityStatus)) {
            throw new StaffError("INVALID_INPUT", "克数或质量状态无效。", 400);
          }
          if (line.unitCostPerGramMinor !== undefined && (!Number.isSafeInteger(line.unitCostPerGramMinor) || line.unitCostPerGramMinor < 0 || line.unitCostPerGramMinor > 10000000)) {
            throw new StaffError("INVALID_INPUT", "成本分/克无效。", 400);
          }
          return { greenBeanLotId: identifier(line.greenBeanLotId), locationId: identifier(line.locationId),
            quantityGrams: line.quantityGrams, qualityStatus: line.qualityStatus,
            ...(line.unitCostPerGramMinor !== undefined ? {unitCostPerGramMinor:line.unitCostPerGramMinor,currencyCode:"CNY"} : {}) };
        });
        payload = { action: "draft_and_post", idempotencyKey: key, notes: body.notes, lines };
      } else {
        if (!Array.isArray(body.expectedLines) || !body.expectedLines.length || body.expectedLines.length > 100) {
          throw new StaffError("INVALID_INPUT", "请逐项确认实际称量。", 400);
        }
        const expectedLines = body.expectedLines.map(line => {
          if (!line || typeof line !== "object" || !Number.isSafeInteger(line.grams) || line.grams <= 0 || line.grams > 10000000) {
            throw new StaffError("INVALID_INPUT", "实际克数无效。", 400);
          }
          return { id: identifier(line.id), grams: line.grams };
        });
        if (new Set(expectedLines.map(l => l.id)).size !== expectedLines.length) throw new StaffError("INVALID_INPUT", "重复投入行。", 400);
        payload = { batchId: identifier(body.batchId), expectedLines, idempotencyKey: key };
      }
      const result = await invokeInventoryRpc(client, studio.id, receipt ? "create_goods_receipt" : "issue_roast_batch", payload);
      if (!result.ok) {
        const code = result.error.code;
        if (code === "FORBIDDEN" || code === "ENTITLEMENT_REQUIRED") throw new StaffError(code, "当前权限不可执行。", 403);
        if (code === "NOT_FOUND") throw new StaffError(code, "找不到工作室记录。", 404);
        if (code === "CONFLICT" || code === "INSUFFICIENT_STOCK" || code === "QUALITY_BLOCKED") throw new StaffError(code, "单据已变化或可用库存不足，请刷新核对。", 409);
        if (code === "INVALID_INPUT") throw new StaffError(code, "输入无效，请核对明细。", 422);
        throw new StaffError("WRITE_UNCONFIRMED", "未能确认写入结果。请使用原请求重试，勿重复建单。", 503);
      }
      if (receipt && result.value.ok === true && result.value.posted === true && typeof result.value.documentId === "string") {
        return staffOk({ documentId: result.value.documentId, posted: true });
      }
      if (!receipt && result.value.ok === true && result.value.batchId === payload.batchId && ["ready", "roasting"].includes(String(result.value.status))) {
        return staffOk({ batchId: payload.batchId, status: result.value.status });
      }
      throw new StaffError("WRITE_UNCONFIRMED", "写入结果未确认，请使用原请求重试。", 503);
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
