import { jsonError, jsonOk } from "@/lib/api";
import { listSandboxInvoices } from "@/lib/sandbox-billing";
import { sandboxBillingConfig } from "@/lib/sandbox-billing-config";
import { verifiedStudioUser } from "@/lib/studio-auth-v3";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await verifiedStudioUser();
  if (!auth.ok) return auth.response;
  const { supabase } = auth;
  const { data: admin, error } = await supabase.rpc("platform_access_v2");
  if (error) return jsonError("BILLING_UNAVAILABLE", "暂时无法核对平台权限。", 503);
  if (admin !== true) return jsonError("FORBIDDEN", "当前账号没有平台管理权限。", 403);

  const offset = new URL(request.url).searchParams.get("offset") ?? "0";
  if (!/^\d{1,5}$/.test(offset)) return jsonError("INVALID_INPUT", "分页标识无效。", 400);
  const config = sandboxBillingConfig();
  try {
    const ledger = config ? listSandboxInvoices(config.ledger, Number(offset)) : { invoices: [], hasMore: false };
    const { data: stripeEvents, error: stripeError } = await supabase.rpc("platform_stripe_events_v12");
    const response = jsonOk({ sandboxEnabled: Boolean(config), ...ledger,
      stripeEvents: stripeError || !Array.isArray(stripeEvents) ? null : stripeEvents });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch {
    return jsonError("BILLING_UNAVAILABLE", "沙箱账本暂不可用。", 503);
  }
}
