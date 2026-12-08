"use client";

import { FormEvent, Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { safeAuthDestination } from "@/lib/auth-destination";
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
  const next = safeAuthDestination(searchParams.get("next"));
  const invite = searchParams.get("invite");
  const urlError = searchParams.get("error");
  const demoErrorKey = process.env.NODE_ENV === "development" ? searchParams.get("demoError") : null;

  const configured = useMemo(() => isSupabaseConfigured(), []);
  const demoError =
    demoErrorKey && DEMO_ERROR_MESSAGES[demoErrorKey]
      ? DEMO_ERROR_MESSAGES[demoErrorKey]
      : null;
  // 截图/联调：带 demoError 时仍展示表单，便于验错误态
  const showForm = configured || Boolean(demoError);

  const [mode, setMode] = useState<Mode>(
    demoErrorKey === "expired_magic" ? "magic" : searchParams.get("mode") === "register" ? "register" : "password",
  );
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
  const [error, setError] = useState<string | null>(demoError ?? urlError);

  useEffect(() => {
    if (process.env.NODE_ENV === "development" && !configured) {
      console.info(
        "[login] 未连接云端：设置 NEXT_PUBLIC_SUPABASE_URL 与可发布密钥后即可启用邮箱登录。详见 README / docs/supabase-sync.md",
      );
    }
  }, [configured]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (!configured) {
      setError("当前未连接云端，请使用离线预览，或由老板完成云端配置后再登录。");
      return;
    }

    const trimmed = email.trim();
    if (!trimmed) {
      setError("请输入邮箱");
      return;
    }

    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();

      const dest = invite ? `/invite/accept?token=${encodeURIComponent(invite)}` : next;
      if (mode === "register") {
        if (password.length < 12) {
          setError("请使用至少 12 个字符的密码。");
          return;
        }
        const { error: signupError } = await supabase.auth.signUp({
          email: trimmed,
          password,
          options: { emailRedirectTo: `${window.location.origin}/auth/verify?next=${encodeURIComponent(dest)}` },
        });
        if (signupError && !["user_already_exists", "email_exists"].includes(signupError.code ?? "")) {
          setError(mapAuthError(signupError.message));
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
          setError(mapAuthError(resetError.message));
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
              invite ? `/invite/accept?token=${encodeURIComponent(invite)}` : next,
            )}`,
          },
        });
        if (magicError && !["user_not_found", "otp_disabled", "signup_disabled"].includes(magicError.code ?? "")) {
          setError(mapAuthError(magicError.message));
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
        setError(mapAuthError(signError.message));
        return;
      }
      router.replace(dest);
      router.refresh();
    } catch (err) {
      setError(mapAuthError(err instanceof Error ? err.message : "登录失败"));
    } finally {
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
          {mode === "forgot" ? "重置密码" : mode === "register" ? "注册账号" : "工作室登录"}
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

        {!showForm ? (
          <div className="mt-5 flex flex-col gap-3" role="status">
            <p className="text-sm font-semibold text-foreground">离线预览</p>
            <p className="text-sm leading-relaxed text-text-secondary">
              未连接云端时无需登录，可直接进入工作台查看演示数据。
            </p>
            <Link
              href="/"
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
                  onClick={() => setMode("password")}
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
                  onClick={() => setMode("magic")}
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
              <label className="flex flex-col gap-1.5 text-sm font-semibold text-foreground">
                密码
                <input
                  type="password"
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="min-h-11 rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-foreground placeholder:text-text-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
                />
              </label>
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
                  onClick={() => setMode("password")}
                >
                  返回登录
                </button>
              ) : (
                <button
                  type="button"
                  className="text-text-secondary hover:text-foreground"
                  onClick={() => {
                    setMode("forgot");
                    setError(null);
                    setMessage(null);
                  }}
                >
                  忘记密码？
                </button>
              )}
              {mode !== "register" && (
                <button type="button" className="text-text-secondary hover:text-foreground"
                  onClick={() => { setMode("register"); setPassword(""); setError(null); setMessage(null); }}>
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

export function mapAuthError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("invalid login") || lower.includes("invalid credentials")) {
    return "邮箱或密码不正确";
  }
  if (lower.includes("email not confirmed")) {
    return "邮箱或密码不正确。若刚注册，请先验证邮箱。";
  }
  if (
    lower.includes("otp_expired") ||
    lower.includes("otp expired") ||
    lower.includes("magic link") ||
    (lower.includes("expired") && lower.includes("link")) ||
    lower.includes("token has expired") ||
    lower.includes("flow state")
  ) {
    return "登录链接已过期或无效，请重新发送";
  }
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "尝试过于频繁，请稍后再试";
  }
  if (lower.includes("user not found")) {
    return "邮箱或密码不正确";
  }
  if (lower.includes("network") || lower.includes("fetch") || lower.includes("failed to fetch")) {
    return "网络不可用，请检查连接后重试";
  }
  return "暂时无法完成操作，请稍后重试。";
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
