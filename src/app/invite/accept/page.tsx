import Link from "next/link";
import { getAuthUser } from "@/lib/supabase/server";
import { loginInviteDestination } from "@/lib/login-flow";
import { InviteActions } from "./invite-actions";

export default async function InviteAcceptPage({ searchParams }: {
  searchParams: Promise<{ token?: string; invite?: string }>;
}) {
  const params = await searchParams;
  const value = params.token || params.invite;
  const token = typeof value === "string" && loginInviteDestination(value) ? value : null;
  const user = token ? await getAuthUser().catch(() => null) : null;
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-md space-y-4 border border-border bg-bg-elevated p-6 md:p-7">
        <p className="text-xs font-semibold tracking-[0.12em] text-text-secondary">三兄弟咖啡 OS</p>
        <h1 className="text-[22px] font-semibold">接受工作室邀请</h1>
        {token ? (
          <InviteActions key={token} token={token} email={user?.email ?? null} />
        ) : (
          <>
            <p role="alert">邀请链接不完整，请打开邀请方发送的最新链接。</p>
            <Link className="underline" href="/login">返回登录</Link>
          </>
        )}
      </div>
    </main>
  );
}
