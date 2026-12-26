import { emailLoginPath, emailReturnReason, safeLoginDestination } from "@/lib/login-flow";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeLoginDestination(searchParams.get("next"));
  function go(path: string) {
    const response = NextResponse.redirect(new URL(path, origin));
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }

  if (!isSupabaseConfigured()) return go(emailLoginPath(next, "unavailable"));
  if (!code || searchParams.has("error") || searchParams.has("error_code")) {
    return go(emailLoginPath(next, emailReturnReason(searchParams.get("error_code") ?? undefined)));
  }

  try {
    const supabase = await createServerSupabaseClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data?.session) return go(next);
    return go(emailLoginPath(next, emailReturnReason(error?.code, error?.status)));
  } catch {
    return go(emailLoginPath(next, "unavailable"));
  }
}
