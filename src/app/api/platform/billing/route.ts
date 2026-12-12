import { jsonError, jsonOk } from "@/lib/api";
import { listSandboxInvoices } from "@/lib/sandbox-billing";
import { sandboxBillingConfig } from "@/lib/sandbox-billing-config";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!isSupabaseConfigured()) return jsonError("AUTH_UNAVAILABLE", "当前环境未连接认证服务。", 503);
  const supabase = await createServerSupabaseClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError?.code === "user_banned" || (user && !user.email_confirmed_at)) {
    return jsonError("FORBIDDEN", "当前账号无法访问平台账单。", 403);
  }
  if (!user) return jsonError("UNAUTHENTICATED", "请先登录。", 401);
  const { data: admin, error } = await supabase.rpc("platform_access_v2");
  if (error) return jsonError("BILLING_UNAVAILABLE", "暂时无法核对平台权限。", 503);
  if (admin !== true) return jsonError("FORBIDDEN", "当前账号没有平台管理权限。", 403);

  const offset = new URL(request.url).searchParams.get("offset") ?? "0";
  if (!/^\d{1,5}$/.test(offset)) return jsonError("INVALID_INPUT", "分页标识无效。", 400);
  const config = sandboxBillingConfig();
  try {
    const ledger = config ? listSandboxInvoices(config.ledger, Number(offset)) : { invoices: [], hasMore: false };
    const response = jsonOk({ sandboxEnabled: Boolean(config), ...ledger });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return jsonError("BILLING_UNAVAILABLE", "沙箱账本暂不可用。", 503);
  }
}
