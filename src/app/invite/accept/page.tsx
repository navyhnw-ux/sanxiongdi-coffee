"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function AcceptInner() {
  const params = useSearchParams();
  const router = useRouter();
  const offeredToken = params.get("token") || params.get("invite");
  const token = offeredToken && /^[A-Za-z0-9_-]{43}$/.test(offeredToken) ? offeredToken : null;
  const [status, setStatus] = useState<"idle" | "loading" | "ok" | "error">(
    token ? "idle" : "error",
  );
  const [wrongAccount, setWrongAccount] = useState(false);
  const [message, setMessage] = useState(
    token ? "点击下方按钮加入工作室" : "邀请链接无效或已过期",
  );

  async function respond(action: "accept" | "decline") {
    if (!token || status === "loading") return;
    setStatus("loading");
    setMessage(action === "accept" ? "正在加入工作室…" : "正在拒绝邀请…");
    try {
      const res = await fetch("/api/studio/invites/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, action }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setStatus("error");
        setWrongAccount(json.error?.code === "EMAIL_MISMATCH");
        setMessage(json.error?.message ?? "无法接受邀请");
        return;
      }
      setStatus("ok");
      setMessage(json.value?.message ?? "已加入工作室");
      router.replace(action === "accept" ? "/" : "/settings/account");
    } catch {
      setStatus("error");
      setMessage("网络不可用，请稍后重试");
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10 md:px-6">
      <div className="w-full max-w-md border border-border bg-bg-elevated p-6 md:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary">
          三兄弟咖啡
        </p>
        <h1 className="mt-2 text-[22px] font-semibold tracking-tight text-foreground">
          接受邀请
        </h1>
        <p
          className={cn(
            "mt-3 text-sm",
            status === "error" ? "text-status-hold" : "text-text-secondary",
          )}
          role={status === "error" ? "alert" : "status"}
        >
          {message}
        </p>
        {status === "idle" || status === "error" ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {token ? (
              <button
                type="button"
                className={cn(
                  buttonVariants({ size: "lg" }),
                  "min-h-11 rounded-md",
                )}
                onClick={() => void respond("accept")}
              >
                接受邀请
              </button>
            ) : null}
            {token && <button className="min-h-11 px-3 text-text-secondary" type="button"
              onClick={() => void respond("decline")}>拒绝邀请</button>}
            <Link
              prefetch={false}
              href={token ? `/login?invite=${encodeURIComponent(token)}` : "/login"}
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "min-h-11 rounded-md",
              )}
            >
              登录或注册
            </Link>
            {wrongAccount && token ? (
              <form action="/auth/logout" method="post">
                <input type="hidden" name="invite" value={token} />
                <button className="min-h-11 px-3 text-text-secondary underline" type="submit">
                  退出并使用受邀邮箱
                </button>
              </form>
            ) : null}
          </div>
        ) : null}
      </div>
    </main>
  );
}

export default function InviteAcceptPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-background text-sm text-text-secondary">
          加载中…
        </main>
      }
    >
      <AcceptInner />
    </Suspense>
  );
}
