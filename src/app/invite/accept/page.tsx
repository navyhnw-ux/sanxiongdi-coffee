"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

function AcceptInner() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") || params.get("invite");
  const [status, setStatus] = useState<"idle" | "loading" | "ok" | "error">(
    token ? "idle" : "error",
  );
  const [message, setMessage] = useState(
    token ? "点击下方按钮加入工作室" : "邀请链接无效或已过期",
  );

  async function accept() {
    if (!token) return;
    setStatus("loading");
    setMessage("正在加入工作室…");
    try {
      const res = await fetch("/api/studio/invites/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        setStatus("error");
        setMessage(json.error?.message ?? "无法接受邀请");
        return;
      }
      setStatus("ok");
      setMessage(json.value?.message ?? "已加入工作室");
      window.setTimeout(() => router.replace("/settings/studio/members"), 1200);
    } catch {
      setStatus("error");
      setMessage("网络不可用，请稍后重试");
    }
  }

  useEffect(() => {
    if (!token) return;
    const t = window.setTimeout(() => {
      void accept();
    }, 0);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount when token present
  }, [token]);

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
                onClick={() => void accept()}
              >
                接受邀请
              </button>
            ) : null}
            <Link
              href={`/login?invite=${encodeURIComponent(token ?? "")}`}
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "min-h-11 rounded-md",
              )}
            >
              前往登录
            </Link>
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
