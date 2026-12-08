import { isSameOriginMutation } from "@/lib/same-origin";
import { clearActiveStudioCookie } from "@/lib/active-studio-context";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) return new NextResponse("Forbidden", { status: 403 });
  const origin = request.headers.get("origin")!;
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut({ scope: "local" });
  }
  await clearActiveStudioCookie();
  return NextResponse.redirect(`${origin}/login`, { status: 303 });
}

export async function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/login", request.url));
}
