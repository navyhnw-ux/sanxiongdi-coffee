import { clearActiveStudioCookie } from "@/lib/active-studio-context";
import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export async function POST(request: NextRequest) {
  const origin = request.nextUrl.origin;
  if (isSupabaseConfigured()) {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
  }
  await clearActiveStudioCookie();
  return NextResponse.redirect(`${origin}/login`, { status: 303 });
}

export async function GET(request: NextRequest) {
  return POST(request);
}
