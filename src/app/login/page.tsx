"use client";

import { FormEvent, Suspense, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { authMessage, loginInviteDestination, safeLoginDestination } from "@/lib/login-flow";
import { cn } from "@/lib/utils";

type Mode = "password" | "magic" | "forgot" | "register";

/** 设计/截图用：强制展示带原因文案的登录错误态（不依赖真实云端）。 */
const DEMO_ERROR_MESSAGES: Record<string, string> = {
  wrong_password: "邮箱或密码不正确",
  unconfirmed: "邮箱尚未确认，请先点击确认邮件",
  expired_magic: "登录链接已过期或无效，请重新发送",
  network: "网络不可用，请检查连接后重试",
};

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeLoginDestination(searchParams.get("next"));
  const invite = loginInviteDestination(searchParams.get("invite"), next);
  const destination = invite ?? next;
  const isTablet = /^\/tablet(?:[/?#]|$)/.test(next);
  const urlError = searchParams.get("error");
  const demoErrorKey = process.env.NODE_ENV === "development" ? searchParams.get("demoError") : null;

  const configured = isSupabaseConfigured();
  const demoError =
    demoErrorKey && DEMO_ERROR_MESSAGES[demoErrorKey]
      ? DEMO_ERROR_MESSAGES[demoErrorKey]
      : null;
  // 截图/联调：带 demoError 时仍展示表单，便于验错误态
  const showForm = configured || Boolean(demoError);

  const modeHint = searchParams.get("mode");
  const [mode, setMode] = useState<Mode>(() => {
    if (modeHint === "register" || modeHint === "forgot") return modeHint;
    return demoErrorKey === "expired_magic" || modeHint === "magic" ? "magic" : "password";
  });
  const submission = useRef(false);
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState(
    demoError ? "roaster@studio.example" : "",
  );
  const [password, setPassword] = useState(
    demoError && demoErrorKey !== "expired_magic" ? "wrong-password" : "",
  );
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(
    invite ? "接受邀请：请登录或注册同一邮箱以加入工作室。" : null,
  );
  const [error, setError] = useState<string | null>(
    demoError ?? (urlError ? authMessage(urlError, "登录链接无法使用，请重新发送") : null),
  );

  function switchMode(nextMode: Mode) {
    if (submission.current) return;
    setMode(nextMode);
    setError(null);
    setMessage(null);
    setPassword("");
    setShowPassword(false);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submission.current) return;
    setError(null);
    setMessage(null);

    if (!configured) {
      setError("当前未连接云端，请使用离线预览，或由老板完成云端配置后再登录。");
      return;
    }

    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("请输入有效的邮箱地址");
      return;
    }

    submission.current = true;
    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();

      if (mode === "register") {
        if (password.length < 12) {
          setError("请使用至少 12 个字符的密码。");
          return;
        }
        const { error: signupError } = await supabase.auth.signUp({
          email: trimmed,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/verify?next=${encodeURIComponent(destination)}` },
        });
        if (signupError && !["user_already_exists", "email_exists"].includes(signupError.code ?? "")) {
          setError(authMessage(signupError.message));
          return;
        }
        setMessage("请查看邮箱。如果此邮箱可以注册，我们会发送验证链接。已有账号可以直接登录。");
        return;
      }

      if (mode === "forgot") {
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(
          trimmed,
          {
            redirectTo: `${window.location.origin}/auth/confirm`,
          },
        );
        if (resetError && resetError.code !== "user_not_found") {
          setError(authMessage(resetError.message));
          return;
        }
        setMessage("如果此邮箱可以重置密码，你会收到一封邮件。");
        return;
      }

      if (mode === "magic") {
        const { error: magicError } = await supabase.auth.signInWithOtp({
          email: trimmed,
          options: {
            shouldCreateUser: false,
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
              destination,
            )}`,
          },
        });
        if (magicError && !["user_not_found", "otp_disabled", "signup_disabled"].includes(magicError.code ?? "")) {
          setError(authMessage(magicError.message));
          return;
        }
        setMessage("如果此邮箱可以登录，你会收到一封邮件。");
        return;
      }

      if (!password) {
        setError("请输入密码");
        return;
      }

      const { error: signError } = await supabase.auth.signInWithPassword({
        email: trimmed,
        password,
      });
      if (signError) {
        setError(authMessage(signError.message));
        return;
      }
      router.replace(destination);
      router.refresh();
    } catch (err) {
      setError(authMessage(err instanceof Error ? err.message : "登录失败"));
    } finally {
      submission.current = false;
      setLoading(false);
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10 md:px-6">
      <div className="w-full max-w-[400px] border border-border bg-bg-elevated p-6 md:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary">
          <Link href="/welcome" className="hover:text-foreground">
            三兄弟咖啡
          </Link>
        </p>
        <h1 className="mt-2 text-[22px] font-semibold tracking-tight text-foreground">
          {mode === "forgot" ? "重置密码" : mode === "register" ? "注册账号" : isTablet ? "iPad 工作台登录" : "工作室登录"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">
          {configured
            ? invite
              ? "登录后将加入受邀工作室。"
              : "登录后电脑与手机共享同一套台账。"
            : demoError
              ? "登录遇到问题，请根据下方提示处理。"
              : "当前未连接云端，可先离线预览。"}
        </p>

        {!invite && <Link href="/pricing" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">查看会员套餐与定价</Link>}

        {!showForm ? (
          <div className="mt-5 flex flex-col gap-3" role="status">
            <p className="text-sm font-semibold text-foreground">离线预览</p>
            <p className="text-sm leading-relaxed text-text-secondary">
              当前未连接云端。只有本机运行的离线台账可用。
            </p>
            <Link
              href={next}
              className={cn(
                buttonVariants({ size: "lg" }),
                "min-h-11 w-full rounded-md bg-primary text-base font-semibold text-text-on-primary hover:bg-primary-hover",
              )}
            >
              进入工作台
            </Link>
          </div>
        ) : (
          <form className="mt-5 flex flex-col gap-3.5" onSubmit={onSubmit} noValidate>
            {mode !== "forgot" && mode !== "register" ? (
              <div
                className="grid grid-cols-2 gap-1 rounded-md bg-bg-subtle p-1"
                role="tablist"
                aria-label="登录方式"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "password"}
                  className={cn(
                    "min-h-11 rounded-sm border-0 bg-transparent text-sm text-text-secondary",
                    mode === "password" &&
                      "bg-bg-elevated font-semibold text-foreground shadow-sm",
                  )}
                  disabled={loading}
                  onClick={() => switchMode("password")}
                >
                  密码登录
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={mode === "magic"}
                  className={cn(
                    "min-h-11 rounded-sm border-0 bg-transparent text-sm text-text-secondary",
                    mode === "magic" &&
                      "bg-bg-elevated font-semibold text-foreground shadow-sm",
                  )}
                  disabled={loading}
                  onClick={() => switchMode("magic")}
                >
                  邮箱链接
                </button>
              </div>
            ) : null}

            <label className="flex flex-col gap-1.5 text-sm font-semibold text-foreground">
              邮箱
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.example"
                required
                className="min-h-11 rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-foreground placeholder:text-text-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              />
            </label>

            {mode === "password" || mode === "register" ? (
              <div className="flex flex-col gap-1.5 text-sm font-semibold text-foreground">
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password">密码</label>
                  <button
                    type="button"
                    aria-pressed={showPassword}
                    className="min-h-11 px-2 text-text-secondary"
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    {showPassword ? "隐藏密码" : "显示密码"}
                  </button>
                </div>
                <input
                  id="login-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="min-h-11 rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-foreground placeholder:text-text-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                />
              </div>
            ) : null}

            {error ? (
              <p
                className="rounded-md bg-status-hold-bg px-3 py-2.5 text-sm text-status-hold"
                role="alert"
              >
                {error}
              </p>
            ) : null}
            {message ? (
              <p
                className="rounded-md bg-status-pass-bg px-3 py-2.5 text-sm text-status-pass"
                role="status"
              >
                {message}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className={cn(
                buttonVariants({ size: "lg" }),
                "min-h-11 w-full rounded-md bg-primary text-base font-semibold text-text-on-primary hover:bg-primary-hover disabled:opacity-60",
              )}
            >
              {loading
                ? "处理中…"
                : mode === "forgot"
                  ? "发送重置邮件"
                  : mode === "magic"
                    ? "发送登录链接"
                    : mode === "register" ? "发送验证邮件" : "登录"}
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              {mode === "forgot" || mode === "register" ? (
                <button
                  type="button"
                  className="text-text-secondary hover:text-foreground"
                  disabled={loading}
                  onClick={() => switchMode("password")}
                >
                  返回登录
                </button>
              ) : (
                <button
                  type="button"
                  className="text-text-secondary hover:text-foreground"
                  disabled={loading}
                  onClick={() => switchMode("forgot")}
                >
                  忘记密码？
                </button>
              )}
              {mode !== "register" && (
                <button type="button" className="text-text-secondary hover:text-foreground"
                  disabled={loading} onClick={() => switchMode("register")}>
                  注册账号
                </button>
              )}
            </div>
          </form>
        )}
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center bg-background px-4 text-foreground">
          <p className="text-sm text-text-secondary">加载登录页…</p>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
