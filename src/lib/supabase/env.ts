/**
 * Supabase 环境探测：仅 URL + 可发布密钥。
 * 无凭据 → 本地 SQLite；有凭据 → 云端 Postgres + Auth + RLS。
 */

export function getSupabaseUrl(): string | undefined {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  return url || undefined;
}

/** 优先 publishable key，兼容旧 anon key 名 */
export function getSupabasePublishableKey(): string | undefined {
  const pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (pub) return pub;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return anon || undefined;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseUrl() && getSupabasePublishableKey());
}

export function assertNoServiceRoleInEnv(): void {
  const suspects = [
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY,
  ];
  for (const v of suspects) {
    if (v && v.trim()) {
      throw new Error(
        "检测到 service_role 环境变量：本应用禁止在客户端/服务端路由使用 service_role。请移除。",
      );
    }
  }
}
