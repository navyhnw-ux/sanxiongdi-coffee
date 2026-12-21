/**
 * These project origins are public identifiers, verified against Vercel's
 * environment bindings. Update this allowlist deliberately when moving projects.
 * Local integration tests may use their own gateway; hosted traffic must not.
 */
export const MP_HOSTED_ORIGINS = {
  preview: "https://dcxnzyylpzjnalqdpwpt.supabase.co",
  production: "https://ehtorkecueqatwympgsy.supabase.co",
} as const;

type GatewayEnvironment = {
  VERCEL_GIT_COMMIT_REF?: string;
  VERCEL_ENV?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  MP_CLOUD_GATEWAY_URL?: string;
  MP_QA_PUBLIC_READ_KEY?: string;
  MP_QA_ENTRY_KEY?: string;
};

function exactHttpsUrl(raw: string | undefined): URL | null {
  if (!raw?.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "https:" || url.username || url.password ||
      url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

export function resolveMpGateway(env: GatewayEnvironment): string | null {
  const gateway = exactHttpsUrl(env.MP_CLOUD_GATEWAY_URL);
  if (!gateway) return null;
  if (env.VERCEL_ENV === "preview" || env.VERCEL_ENV === "production") {
    const expected = MP_HOSTED_ORIGINS[env.VERCEL_ENV];
    const database = exactHttpsUrl(env.NEXT_PUBLIC_SUPABASE_URL);
    const path = env.VERCEL_ENV === "preview" && env.VERCEL_GIT_COMMIT_REF === "codex/v1.2-commercial"
      ? "/functions/v1/mp-gateway-v12" : "/functions/v1/mp-gateway";
    if (!database || database.origin !== expected || database.pathname !== "/" ||
      gateway.origin !== expected ||
      ![path, path + "/"].includes(gateway.pathname)) return null;
    const readKey = env.MP_QA_PUBLIC_READ_KEY;
    const entryKey = env.MP_QA_ENTRY_KEY;
    if (env.VERCEL_ENV === "preview") {
      if (!readKey || !entryKey || !/^[a-f0-9]{64}$/.test(readKey) ||
        !/^[a-f0-9]{64}$/.test(entryKey) || readKey === entryKey) return null;
    } else if (readKey !== undefined || entryKey !== undefined) {
      // Internal catalogue credentials must never be relayed by the public app.
      return null;
    }
  }
  return gateway.toString().replace(/\/$/, "");
}
