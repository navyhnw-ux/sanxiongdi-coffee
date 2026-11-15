import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import {
  assertNoServiceRoleInEnv,
  getSupabasePublishableKey,
  getSupabaseUrl,
  isSupabaseConfigured,
} from "./env";

export async function createServerSupabaseClient() {
  assertNoServiceRoleInEnv();
  if (!isSupabaseConfigured()) {
    throw new Error("未配置 Supabase");
  }

  const cookieStore = await cookies();
  return createServerClient(getSupabaseUrl()!, getSupabasePublishableKey()!, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Component 中可能无法写 cookie；middleware 会刷新会话
        }
      },
    },
  });
}

export async function getAuthUser() {
  if (!isSupabaseConfigured()) return null;
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

/** 云端模式返回 auth.uid()；本地 SQLite 返回 LOCAL_OWNER_ID */
export async function resolveOwnerId(
  localOwnerId: string,
): Promise<{ mode: "sqlite" | "supabase"; ownerId: string }> {
  if (!isSupabaseConfigured()) {
    return { mode: "sqlite", ownerId: localOwnerId };
  }
  const user = await getAuthUser();
  if (!user) {
    throw new Error("UNAUTHENTICATED");
  }
  return { mode: "supabase", ownerId: user.id };
}
