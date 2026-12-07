"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { authMessage } from "@/lib/login-flow";
import { cn } from "@/lib/utils";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [readyForLogin, setReadyForLogin] = useState(false);

  async function endRecoverySession() {
    setError(null);
    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
      if (signOutError) throw signOutError;
      setReadyForLogin(true);
    } catch {
      setError("密码已更新。暂时无法结束重置会话，请重试后再登录。");
    } finally {
      setLoading(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("新密码至少需要 8 位");
      return;
    }
    if (password !== confirmPassword) {
      setError("两次输入的密码不一致");
      return;
    }
    if (!isSupabaseConfigured()) {
      setError("当前未连接云端，暂时无法修改密码");
      return;
    }

    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(
          updateError.message.toLowerCase().includes("session")
            ? "重置链接已失效或已过期，请返回登录页重新发送邮件"
            : authMessage(updateError.message, "密码更新失败，请重试"),
        );
        return;
      }
      setPassword("");
      setConfirmPassword("");
      setSuccess(true);
      await endRecoverySession();
    } catch (caught) {
      setError(authMessage(caught instanceof Error ? caught.message : "", "密码更新失败，请重试"));
    } finally {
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
          设置新密码
        </h1>
        {success ? (
          <div className="mt-5 flex flex-col gap-3">
            <p className="text-sm leading-relaxed text-status-pass" role="status">
              {readyForLogin ? "密码已更新，请使用新密码重新登录。" : "密码已更新。"}
            </p>
            {error ? <p className="text-sm text-status-hold" role="alert">{error}</p> : null}
            {readyForLogin ? (
              <button
                type="button"
                onClick={() => window.location.assign("/login")}
                className={cn(buttonVariants({ size: "lg" }), "min-h-11 w-full rounded-md")}
              >
                使用新密码登录
              </button>
            ) : (
              <button
                type="button"
                disabled={loading}
                onClick={() => void endRecoverySession()}
                className={cn(buttonVariants({ size: "lg" }), "min-h-11 w-full rounded-md")}
              >
                {loading ? "正在结束重置会话…" : "重试结束重置会话"}
              </button>
            )}
          </div>
        ) : (
          <form className="mt-5 flex flex-col gap-3.5" onSubmit={onSubmit}>
            <p className="text-sm leading-relaxed text-text-secondary">
              请设置至少 8 位的新密码。若链接已过期，请返回登录页重新发送重置邮件。
            </p>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-foreground">
              新密码
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
                className="min-h-11 rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-foreground placeholder:text-text-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-foreground">
              确认新密码
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                minLength={8}
                required
                className="min-h-11 rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-foreground placeholder:text-text-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              />
            </label>
            {error ? (
              <p className="rounded-md bg-status-hold-bg px-3 py-2.5 text-sm text-status-hold" role="alert">
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={loading}
              className={cn(buttonVariants({ size: "lg" }), "min-h-11 w-full rounded-md bg-primary text-base font-semibold text-text-on-primary hover:bg-primary-hover disabled:opacity-60")}
            >
              {loading ? "正在更新…" : "保存新密码"}
            </button>
            <Link href="/login" className="text-center text-sm text-text-secondary hover:text-foreground">
              返回登录
            </Link>
          </form>
        )}
      </div>
    </main>
  );
}
