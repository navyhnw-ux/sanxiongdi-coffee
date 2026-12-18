import { loginHref, safeLoginDestination } from "@/lib/login-flow";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeLoginDestination(searchParams.get("next"));
  const retry = new URL(loginHref(next, "magic"), origin);

  if (!isSupabaseConfigured()) {
    retry.searchParams.set("error", "当前未连接云端");
    return NextResponse.redirect(retry);
  }

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(new URL(next, origin));
    }
  }

  retry.searchParams.set("error", "otp_expired");
  return NextResponse.redirect(retry);
}
