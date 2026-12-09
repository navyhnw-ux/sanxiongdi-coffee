import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { isStudioRole } from "@/lib/studio-access";
import type { StudioRole } from "@/lib/studio-roles";
import {
  ACTIVE_STUDIO_COOKIE,
  activeStudioCookieOptions,
  activeStudioCookieSecure,
  parseActiveStudioId,
} from "@/lib/active-studio";

export type ActiveMembership = {
  ok: true;
  studioId: string;
  role: StudioRole;
  studioName: string | null;
  createdBy: string | null;
  dataOwnerId?: string | null;
};

export type ActiveStudioFailure = {
  ok: false;
  httpStatus: 400 | 409;
  code: "NO_ACTIVE_STUDIO" | "QUERY_FAILED";
  message: string;
};

type MembershipRow = {
  studio_id?: string;
  role?: string;
  studios?:
    | { name?: string | null; created_by?: string | null; data_owner_id?: string | null }
    | Array<{ name?: string | null; created_by?: string | null; data_owner_id?: string | null }>
    | null;
};

function miss(message: string): ActiveStudioFailure {
  return {
    ok: false,
    httpStatus: 409,
    code: "NO_ACTIVE_STUDIO",
    message,
  };
}

function studioFields(row: MembershipRow) {
  const studio = Array.isArray(row.studios) ? row.studios[0] : row.studios;
  return {
    studioName: studio?.name ?? null,
    createdBy: studio?.created_by ?? null,
    ...(studio?.data_owner_id ? { dataOwnerId: studio.data_owner_id } : {}),
  };
}

function toMembership(
  row: MembershipRow | null,
  studioId: string,
): ActiveMembership | ActiveStudioFailure {
  if (!row?.studio_id || row.studio_id.toLowerCase() !== studioId) {
    return miss("当前工作室无效或你已不是其成员");
  }
  const role = String(row.role ?? "");
  if (!isStudioRole(role)) {
    return miss("当前工作室角色无效");
  }
  const fields = studioFields(row);
  return {
    ok: true,
    studioId,
    role,
    studioName: fields.studioName,
    createdBy: fields.createdBy,
  };
}

/** 按明确的工作室 id 读成员。不读 Cookie，也不取第一条成员。 */
export async function readStudioMembership(
  supabase: SupabaseClient,
  userId: string,
  studioId: string,
): Promise<ActiveMembership | ActiveStudioFailure> {
  const { data, error } = await supabase
    .from("studio_members")
    .select("studio_id, role, studios(name, created_by, data_owner_id)")
    .eq("user_id", userId)
    .eq("studio_id", studioId)
    .eq("status", "active")
    .maybeSingle();
  if (error) {
    return {
      ok: false,
      httpStatus: 400,
      code: "QUERY_FAILED",
      message: error.message,
    };
  }
  return toMembership((data as MembershipRow | null) ?? null, studioId);
}

/** Cookie 只提供候选 id；角色只来自该工作室的 active 成员行。 */
export async function resolveActiveMembership(
  supabase: SupabaseClient,
  userId: string,
): Promise<ActiveMembership | ActiveStudioFailure> {
  const cookieStore = await cookies();
  const studioId = parseActiveStudioId(
    cookieStore.get(ACTIVE_STUDIO_COOKIE)?.value,
  );
  if (!studioId) {
    return miss("请先选择当前工作室");
  }
  return readStudioMembership(supabase, userId, studioId);
}

export async function writeActiveStudioCookie(studioId: string) {
  const parsed = parseActiveStudioId(studioId);
  if (!parsed) {
    throw new Error("工作室 id 无效");
  }
  const cookieStore = await cookies();
  cookieStore.set(
    ACTIVE_STUDIO_COOKIE,
    parsed,
    activeStudioCookieOptions(activeStudioCookieSecure()),
  );
}

export async function readActiveStudioCookie() {
  const cookieStore = await cookies();
  return cookieStore.get(ACTIVE_STUDIO_COOKIE)?.value ?? null;
}

export async function clearActiveStudioCookie() {
  const cookieStore = await cookies();
  cookieStore.set(ACTIVE_STUDIO_COOKIE, "", {
    ...activeStudioCookieOptions(activeStudioCookieSecure()), maxAge: 0,
  });
}
