"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("密码至少需要 8 位");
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
        setError(updateError.message);
        return;
      }
      setSuccess(true);
      window.setTimeout(() => {
        router.replace("/login?passwordUpdated=1");
        router.refresh();
      }, 1200);
    } catch {
      setError("修改密码失败，请重新打开最新的重置邮件链接");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10 md:px-6">
      <section className="w-full max-w-[400px] border border-border bg-bg-elevated p-6 md:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary">三兄弟咖啡</p>
        <h1 className="mt-2 text-[22px] font-semibold tracking-tight text-foreground">设置新密码</h1>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">邮件验证通过后，请设置一个至少 8 位的新密码。</p>
        {success ? (
          <div className="mt-5 rounded-md bg-status-pass-bg px-3 py-3 text-sm text-status-pass" role="status">
            密码已更新，正在返回登录页…
          </div>
        ) : (
          <form className="mt-5 flex flex-col gap-3.5" onSubmit={onSubmit}>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-foreground">
              新密码
              <input type="password" autoComplete="new-password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} className="min-h-11 rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-foreground" />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-semibold text-foreground">
              确认新密码
              <input type="password" autoComplete="new-password" minLength={8} required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="min-h-11 rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-foreground" />
            </label>
            {error ? <p className="rounded-md bg-status-hold-bg px-3 py-2.5 text-sm text-status-hold" role="alert">{error}</p> : null}
            <button type="submit" disabled={loading} className="min-h-11 w-full rounded-md bg-primary px-4 text-base font-semibold text-text-on-primary hover:bg-primary-hover disabled:opacity-60">
              {loading ? "正在保存…" : "保存新密码"}
            </button>
          </form>
        )}
        <Link href="/login" className="mt-4 inline-block text-sm text-text-secondary hover:text-foreground">返回登录</Link>
      </section>
    </main>
  );
}
