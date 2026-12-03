import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

const ALLOWED_TYPES = new Set(["recovery", "email", "signup", "invite", "magiclink"]);

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const requestedNext = searchParams.get("next") ?? "/";
  const next = requestedNext.startsWith("/") && !requestedNext.startsWith("//")
    ? requestedNext
    : "/";

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(new URL("/login?error=当前未连接云端", origin));
  }

  if (!tokenHash || !type || !ALLOWED_TYPES.has(type)) {
    return NextResponse.redirect(
      new URL("/login?error=邮件验证链接缺少有效令牌，请重新申请", origin),
    );
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as "recovery" | "email" | "signup" | "invite" | "magiclink",
    });

    if (error) {
      return NextResponse.redirect(
        new URL(`/login?error=${encodeURIComponent("邮件链接已过期或已使用，请稍后重新申请")}`, origin),
      );
    }

    return NextResponse.redirect(new URL(next, origin));
  } catch {
    return NextResponse.redirect(
      new URL("/login?error=验证邮件链接失败，请重新打开最新邮件", origin),
    );
  }
}
