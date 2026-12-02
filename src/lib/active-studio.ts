/**
 * 当前 Workspace 只来自 httpOnly Cookie 里的工作室 id。
 * Cookie 不是授权凭证：每次仍须按 studio_members 复核。
 * 不放进浏览器本地存储，不用第一条成员、profiles、owner_id 或 metadata 推断。
 */

export const ACTIVE_STUDIO_COOKIE = "active_studio_id";

const STUDIO_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseActiveStudioId(raw: string | null | undefined): string | null {
  const value = raw?.trim() ?? "";
  if (!STUDIO_ID_RE.test(value)) return null;
  return value.toLowerCase();
}

export function activeStudioCookieOptions(secure: boolean) {
  return {
    httpOnly: true as const,
    sameSite: "lax" as const,
    secure,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  };
}

export function activeStudioCookieSecure() {
  return process.env.NODE_ENV === "production";
}
