import { WriteForbiddenError } from "@/db/runtime";
import { canWriteBusiness, type StudioRole } from "@/lib/studio-roles";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  createServerSupabaseClient,
  getAuthUser,
} from "@/lib/supabase/server";

const CLOSED =
  "没有可信登录身份，此写入入口不可用。不接受客户端自称的角色。";

/**
 * 只用于本轮新增的取消入口。
 * 本地预览没有可信会话，一律拒绝。云端只认服务端会话里的工作室角色。
 */
export async function assertTrustedCancel(): Promise<void> {
  if (!isSupabaseConfigured()) {
    throw new WriteForbiddenError(CLOSED);
  }

  const user = await getAuthUser();
  if (!user) {
    throw new WriteForbiddenError("请先登录后再取消批次。");
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("studio_members")
    .select("role")
    .eq("user_id", user.id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();

  const role = data?.role;
  if (error || typeof role !== "string" || !canWriteBusiness(role as StudioRole)) {
    throw new WriteForbiddenError("只读或无法确认的角色不能取消批次。");
  }
}
