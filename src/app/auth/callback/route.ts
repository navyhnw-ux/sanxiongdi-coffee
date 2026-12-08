import { safeAuthDestination } from "@/lib/auth-destination";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeAuthDestination(searchParams.get("next"));

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent("当前未连接云端")}`);
  }

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, origin));
    }
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("登录链接已过期、已使用或无法验证，请重新发送")}`,
    );
  }

  return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent("缺少授权码或链接已失效")}`);
}
