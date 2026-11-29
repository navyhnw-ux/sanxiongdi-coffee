import { resolveActiveMembership } from "@/lib/active-studio-context";
import { WriteForbiddenError } from "@/db/runtime";
import { canWriteBusiness } from "@/lib/studio-roles";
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
  const active = await resolveActiveMembership(supabase, user.id);
  if (!active.ok || !canWriteBusiness(active.role)) {
    throw new WriteForbiddenError(
      active.ok
        ? "只读或无法确认的角色不能取消批次。"
        : "请先选择当前工作室后再取消批次。",
    );
  }
}
