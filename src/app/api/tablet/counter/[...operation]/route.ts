import { POST as createOrder } from "@/app/api/orders/route";
import { POST as confirmOrder } from "@/app/api/orders/[id]/confirm/route";
import { POST as reserveOrder } from "@/app/api/orders/[id]/reserve/route";
import { POST as shipOrder } from "@/app/api/shipments/route";
import { resolveActiveMembership } from "@/lib/active-studio-context";
import { jsonError } from "@/lib/api";
import { assertStudioCapability, StudioMembershipError } from "@/lib/studio-membership";
import { canWriteBusiness } from "@/lib/studio-roles";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient, getAuthUser } from "@/lib/supabase/server";
import { EXPECTED_STUDIO_HEADER } from "@/lib/tablet-counter";

export const runtime = "nodejs";

export async function POST(req: Request, ctx: { params: Promise<{ operation: string[] }> }) {
  if (!isSupabaseConfigured()) {
    return jsonError("MEMBERSHIP_UNAVAILABLE", "门店结算需要连接工作室。", 503);
  }
  const user = await getAuthUser();
  if (!user) return jsonError("UNAUTHENTICATED", "请先登录后再使用门店结算。", 401);

  const supabase = await createServerSupabaseClient();
  const active = await resolveActiveMembership(supabase, user.id);
  if (!active.ok || !canWriteBusiness(active.role)) {
    return jsonError("FORBIDDEN", "当前工作室角色不能结算。", 403);
  }
  if (req.headers.get(EXPECTED_STUDIO_HEADER) !== active.studioId) {
    return jsonError("FORBIDDEN", "工作室已切换，请回到原工作室后重试。", 403);
  }
  try {
    await assertStudioCapability(supabase, active.studioId, "counter");
  } catch (error) {
    if (!(error instanceof StudioMembershipError)) throw error;
    const status = error.code === "MEMBERSHIP_UNAVAILABLE" ? 503 : 403;
    return jsonError(error.code, error.message, status);
  }

  const operation = (await ctx.params).operation;
  const [resource, id, action] = operation;
  if (operation.length === 1) {
    if (resource === "orders") return createOrder(req);
    if (resource === "shipments") return shipOrder(req);
  }
  if (operation.length === 3 && resource === "orders" && id) {
    const params = Promise.resolve({ id });
    if (action === "confirm") return confirmOrder(req, { params });
    if (action === "reserve") return reserveOrder(req, { params });
  }
  return jsonError("NOT_FOUND", "找不到门店结算操作。", 404);
}
