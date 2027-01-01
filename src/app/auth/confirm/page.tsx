"use client";

import { Suspense, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { authMessage } from "@/lib/login-flow";
import { cn } from "@/lib/utils";

function ConfirmRecoveryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tokenHash = searchParams.get("token_hash") ?? "";
  const type = searchParams.get("type");
  const submitted = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validRequest = /^[A-Za-z0-9_-]{16,256}$/.test(tokenHash) && type === "recovery" &&
    searchParams.getAll("type").length === 1 && searchParams.getAll("token_hash").length === 1;

  async function continueToReset() {
    if (submitted.current) return;
    setError(null);
    if (!validRequest) {
      setError("重置链接缺少必要信息，请返回登录页重新发送邮件。");
      return;
    }
    if (!isSupabaseConfigured()) {
      setError("当前未连接云端，暂时无法验证重置链接。");
      return;
    }

    submitted.current = true;
    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: "recovery",
      });
      if (verifyError) {
        setError(
          verifyError.message.toLowerCase().includes("expired") ||
            verifyError.message.toLowerCase().includes("invalid")
            ? "重置链接已过期或已使用，请返回登录页重新发送。"
            : authMessage(verifyError.message, "验证失败，请重试"),
        );
        return;
      }
      if (!data?.session || !data.user?.email_confirmed_at) {
        setError("暂时无法验证此邮箱，请重新发送重置邮件。");
        return;
      }
      router.replace("/reset-password");
    } catch (caught) {
      setError(authMessage(caught instanceof Error ? caught.message : "", "验证失败，请重试。"));
    } finally {
      submitted.current = false;
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10 md:px-6">
      <div className="w-full max-w-[400px] border border-border bg-bg-elevated p-6 md:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary">
          <Link href="/welcome" className="hover:text-foreground">三兄弟咖啡</Link>
        </p>
        <h1 className="mt-2 text-[22px] font-semibold tracking-tight text-foreground">
          验证密码重置
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">
          点击下方按钮验证邮件，然后设置新密码。为避免邮件安全扫描器提前消耗一次性链接，验证只会在你主动点击后进行。
        </p>
        {!validRequest ? (
          <p className="mt-4 text-sm text-status-hold" role="alert">重置链接缺少必要信息，请重新发送邮件。</p>
        ) : null}
        {error ? (
          <p className="mt-4 rounded-md bg-status-hold-bg px-3 py-2.5 text-sm text-status-hold" role="alert">
            {error}
          </p>
        ) : null}
        <button
          type="button"
          onClick={continueToReset}
          disabled={loading || !validRequest}
          className={cn(
            buttonVariants({ size: "lg" }),
            "mt-5 min-h-11 w-full rounded-md bg-primary text-base font-semibold text-text-on-primary hover:bg-primary-hover disabled:opacity-60",
          )}
        >
          {loading ? "正在验证…" : "验证并设置新密码"}
        </button>
        <Link href="/login" className="mt-4 block text-center text-sm text-text-secondary hover:text-foreground">
          返回登录
        </Link>
      </div>
    </main>
  );
}

export default function ConfirmRecoveryPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-background px-4 text-foreground">
          <p className="text-sm text-text-secondary">正在加载验证页面…</p>
        </main>
      }
    >
      <ConfirmRecoveryContent />
    </Suspense>
  );
}
