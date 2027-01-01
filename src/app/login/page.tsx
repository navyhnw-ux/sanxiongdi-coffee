"use client";

import { FormEvent, Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { parseEmailOtp, signupOtpError, emailReturnMessage, authMessage, loginInviteDestination, safeLoginDestination } from "@/lib/login-flow";
import { mailRetrySeconds, requestLoginCode } from "@/lib/email-login";
import { cn } from "@/lib/utils";

type Mode = "password" | "magic" | "forgot" | "register" | "verify";

/** 设计/截图用：强制展示带原因文案的登录错误态（不依赖真实云端）。 */
const DEMO_ERROR_MESSAGES: Record<string, string> = {
  wrong_password: "邮箱或密码不正确",
  unconfirmed: "邮箱尚未确认，请先点击确认邮件",
  expired_magic: "登录链接已过期或无效，请重新发送",
  network: "网络不可用，请检查连接后重试",
};

function LoginForm() {
  const searchParams = useSearchParams();
  const next = safeLoginDestination(searchParams.get("next"));
  const invite = loginInviteDestination(searchParams.get("invite"), next);
  const destination = invite ?? next;
  const isTablet = /^\/tablet(?:[/?#]|$)/.test(next);
  const urlError = searchParams.get("error_code") || searchParams.get("error");
  const emailNotice = emailReturnMessage(searchParams.get("email_return"));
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
    if (modeHint === "register" || modeHint === "forgot" || modeHint === "verify") return modeHint;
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
  const [otp, setOtp] = useState("");
  const [pendingEmail, setPendingEmail] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const loginCode = Boolean(mode === "magic" && loginEmail && loginEmail === email.trim().toLowerCase());
  const awaitingVerification = Boolean(pendingEmail && pendingEmail === email.trim().toLowerCase());
  const verifying = loginCode || mode === "verify" || (mode === "register" && awaitingVerification);
  const [seconds, setSeconds] = useState(0);
  const cooldown = useRef(0);
  function pauseMail() {
    cooldown.current = Date.now() + 60_000;
    setSeconds(60);
  }
  const sendingMail = !verifying && mode !== "password";
  const cooling = seconds > 0;
  useEffect(() => {
    if (!cooling) return;
    const tick = () => setSeconds(mailRetrySeconds(cooldown.current, Date.now()));
    const timer = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [cooling]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(
    emailNotice ?? (invite ? "接受邀请：请登录或注册同一邮箱以加入工作室。" : null),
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
    setOtp("");
    setShowPassword(false);
  }

  function verificationUrl() {
    return `${window.location.origin}/auth/verify?next=${encodeURIComponent(destination)}`;
  }

  function checkInbox(address: string) {
    setPendingEmail(address);
    pauseMail();
    setPassword("");
    setOtp("");
    setMode("verify");
    setMessage("请查看邮箱，填写最新邮件中的验证码，或打开验证链接。若已完成验证，也可使用密码登录。");
  }

  async function sendLoginCode(address: string) {
    const failure = await requestLoginCode(createBrowserSupabaseClient().auth, address, verificationUrl());
    if (failure) {
      if (failure.status === 429) pauseMail();
      setError(authMessage(failure.message));
      return;
    }
    pauseMail();
    setLoginEmail(address);
    setOtp("");
    setMessage("如果此邮箱可以登录，你会收到一封邮件。输入最新验证码或打开登录链接即可。");
  }

  async function resendVerification() {
    if (submission.current || seconds || !configured) return;
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError("请输入注册时使用的邮箱地址");
      return;
    }
    submission.current = true;
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      if (loginCode) {
        await sendLoginCode(address);
        return;
      }
      const { error: failure } = await createBrowserSupabaseClient().auth.resend({
        type: "signup", email: address, options: { emailRedirectTo: verificationUrl() },
      });
      if (failure && !["user_already_exists", "email_exists", "user_not_found"].includes(failure.code ?? "")) {
        setError(authMessage(failure.message, "暂时无法重新发送验证邮件，请稍后再试。"));
        pauseMail();
        return;
      }
      checkInbox(address);
    } catch {
      setError("网络连接异常，请稍后重新发送。");
    } finally {
      submission.current = false;
      setLoading(false);
    }
  }

  const leaving = useRef(false);
  function finishLogin() {
    window.location.replace(destination);
    leaving.current = true;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submission.current || (sendingMail && cooling)) return;
    setError(null);
    setMessage(null);

    if (!configured) {
      setError("当前未连接云端，请使用离线预览，或由老板完成云端配置后再登录。");
      return;
    }

    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("请输入有效的邮箱地址");
      return;
    }

    submission.current = true;
    setLoading(true);
    try {
      if (mode === "magic" && !verifying) {
        await sendLoginCode(trimmed);
        return;
      }
      const supabase = createBrowserSupabaseClient();

      if (verifying) {
        const token = parseEmailOtp(otp);
        if (!token) {
          setError("请输入邮件中的 6 位数字验证码。");
          return;
        }
        const { data, error: verifyError } = await supabase.auth.verifyOtp({
          email: trimmed, token, type: "email",
        });
        if (verifyError || !data?.session || !data.user?.email_confirmed_at) {
          setError(signupOtpError(verifyError?.code, verifyError?.status));
          return;
        }
        finishLogin();
        return;
      }

      if (mode === "register") {
        if (pendingEmail === trimmed) {
          setError("请先查收验证邮件，或选择重新发送。");
          return;
        }
        if (password.length < 12) {
          setError("请使用至少 12 个字符的密码。");
          return;
        }
        const { data: signup, error: signupError } = await supabase.auth.signUp({
          email: trimmed,
          password,
          options: { emailRedirectTo: verificationUrl() },
        });
        if (signupError && !["user_already_exists", "email_exists"].includes(signupError.code ?? "")) {
          if (signupError.status === 429) pauseMail();
          setError(authMessage(signupError.message));
          return;
        }
        if (signup?.session && signup.user?.email_confirmed_at) {
          finishLogin();
          return;
        }
        checkInbox(trimmed);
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
          if (resetError.status === 429) pauseMail();
          setError(authMessage(resetError.message));
          return;
        }
        pauseMail();
        setMessage("如果此邮箱可以重置密码，你会收到一封邮件。");
        return;
      }

      if (!password) {
        setError("请输入密码");
        return;
      }

      const { data: login, error: signError } = await supabase.auth.signInWithPassword({
        email: trimmed,
        password,
      });
      if (signError) {
        if (signError.code === "email_not_confirmed" || /email not confirmed/i.test(signError.message)) {
          setPendingEmail(trimmed);
          setPassword("");
          setOtp("");
          setMode("verify");
        }
        setError(authMessage(signError.message));
        return;
      }
      if (!login.session || !login.user?.email_confirmed_at) {
        setError("登录未完成，请验证邮箱后重试。");
        return;
      }
      finishLogin();
    } catch (err) {
      setError(verifying ? "验证服务连接异常，请检查网络后重试。" : authMessage(err instanceof Error ? err.message : "登录失败", mode === "register" ? "注册暂不可用，请稍后再试。" : undefined));
    } finally {
      if (!leaving.current) {
        submission.current = false;
        setLoading(false);
      }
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
          {mode === "forgot" ? "重置密码" : loginCode ? "邮箱验证码登录" : verifying ? "验证邮箱" : mode === "register" ? "注册账号" : isTablet ? "iPad 工作台登录" : "工作室登录"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">
          {configured
            ? loginCode
              ? "填写登录邮件中的验证码，也可在原浏览器打开邮件链接。"
              : verifying
              ? "使用注册邮箱和邮件中的 6 位验证码完成验证。"
              : invite
              ? "请使用受邀邮箱。验证并登录后，点击「接受邀请」进入工作室，无需另行申请。"
              : "登录后电脑与手机共享同一套台账。"
            : demoError
              ? "登录遇到问题，请根据下方提示处理。"
              : "当前未连接云端，可先离线预览。"}
        </p>

        {!invite && !emailNotice && !verifying && <Link href="/pricing" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">查看会员套餐与定价</Link>}

        {emailNotice && message === emailNotice && (
          <p role="status" className="mt-4 rounded-md border bg-bg-subtle px-3 py-2.5 text-sm leading-relaxed">
            {emailNotice}
          </p>
        )}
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
            {(mode === "password" || mode === "magic") ? (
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
                  邮箱验证码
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
                disabled={loading}
                autoCapitalize="none"
                spellCheck={false}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setOtp("");
                  setError(null);
                  setMessage(null);
                }}
                placeholder="you@studio.example"
                required
                className="min-h-11 rounded-md border border-border-strong bg-bg-elevated px-3 text-sm text-foreground placeholder:text-text-tertiary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary"
              />
            </label>

            {!verifying && (mode === "password" || mode === "register") ? (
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
                {mode === "register" && <p className="text-xs font-normal text-text-secondary">至少 12 个字符，建议混合使用字母、数字和符号。</p>}
                <input
                  disabled={loading}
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

            {verifying && (
              <label className="flex flex-col gap-1.5 text-sm font-semibold text-foreground">
                邮箱验证码
                <input type="text" inputMode="numeric" autoComplete="one-time-code"
                  aria-label="邮箱验证码" value={otp} maxLength={6} disabled={loading}
                  onChange={(e) => {
                    setOtp(e.target.value.replace(/[^0-9]/g, "").slice(0, 6));
                    setError(null);
                  }}
                  placeholder="000000" required
                  className="min-h-14 rounded-md border border-border-strong bg-background px-3 text-center font-mono text-2xl tracking-[0.35em] tabular-nums"
                />
                <span className="text-xs font-normal text-text-secondary">验证码和邮件确认链接任选一种。请使用最新邮件中的验证码。</span>
              </label>
            )}

            {error ? (
              <p
                className="rounded-md bg-status-hold-bg px-3 py-2.5 text-sm text-status-hold"
                role="alert"
              >
                {error}
              </p>
            ) : null}
            {message && message !== emailNotice ? (
              <p
                className="rounded-md bg-status-pass-bg px-3 py-2.5 text-sm text-status-pass"
                role="status"
              >
                {message}
              </p>
            ) : null}

            {verifying && (
              <button type="button" className="min-h-11 rounded-md border px-3 text-sm disabled:opacity-60"
                disabled={loading || seconds > 0} onClick={() => void resendVerification()}>
                {seconds > 0 ? `${seconds} 秒后可重发验证邮件` : "重新发送验证邮件"}
              </button>
            )}
            <button
              type="submit"
              disabled={loading || (sendingMail && cooling)}
              className={cn(
                buttonVariants({ size: "lg" }),
                "min-h-11 w-full rounded-md bg-primary text-base font-semibold text-text-on-primary hover:bg-primary-hover disabled:opacity-60",
              )}
            >
              {loading
                ? "处理中…"
                : sendingMail && cooling
                  ? `${seconds} 秒后可再次发送`
                : verifying
                  ? "验证并登录"
                  : mode === "forgot"
                  ? "发送重置邮件"
                  : mode === "magic"
                    ? "发送登录邮件"
                    : mode === "register" ? "发送验证邮件" : "登录"}
            </button>

            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              {loginCode ? null : mode === "forgot" || mode === "register" || verifying ? (
                <button
                  type="button"
                  className="text-text-secondary hover:text-foreground"
                  disabled={loading}
                  onClick={() => switchMode("password")}
                >
                  {verifying ? "已完成验证，去登录" : "返回登录"}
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
              {mode === "password" && (
                <button type="button" className="text-text-secondary hover:text-foreground" disabled={loading}
                  onClick={() => switchMode("verify")}>输入注册验证码</button>
              )}
              {mode !== "register" && !verifying && (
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
