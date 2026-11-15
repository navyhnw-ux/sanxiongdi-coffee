"use client";

import { FormEvent, Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";

type Mode = "password" | "magic";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") || "/";
  const urlError = searchParams.get("error");

  const configured = useMemo(() => isSupabaseConfigured(), []);
  const [mode, setMode] = useState<Mode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(urlError);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);

    if (!configured) {
      setError("未配置云端凭据，当前为本地 SQLite 模式，无需登录。");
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

      if (mode === "magic") {
        const { error: magicError } = await supabase.auth.signInWithOtp({
          email: trimmed,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
          },
        });
        if (magicError) {
          setError(mapAuthError(magicError.message));
          return;
        }
        setMessage("已发送登录链接，请查收邮箱后点击完成登录。");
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
      router.replace(next);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "登录失败");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-shell">
      <div className="login-panel">
        <p className="eyebrow">COFFEE LAB OS</p>
        <h1>工作室登录</h1>
        <p className="login-lead">
          {configured
            ? "使用工作室账号登录后，电脑与手机共享同一套库存、曲线与生产数据。"
            : "当前未配置云端凭据，业务数据走本地 SQLite；配置后即可跨设备同步。"}
        </p>

        {!configured ? (
          <div className="login-notice" role="status">
            <p>本地预览模式</p>
            <p className="muted">
              设置 <code>NEXT_PUBLIC_SUPABASE_URL</code> 与可发布密钥后刷新即可启用邮箱登录。
            </p>
            <Link className="btn primary login-cta" href="/">
              进入工作台
            </Link>
          </div>
        ) : (
          <form className="login-form" onSubmit={onSubmit} noValidate>
            <div className="mode-tabs" role="tablist" aria-label="登录方式">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "password"}
                className={mode === "password" ? "active" : ""}
                onClick={() => setMode("password")}
              >
                密码登录
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "magic"}
                className={mode === "magic" ? "active" : ""}
                onClick={() => setMode("magic")}
              >
                邮箱链接
              </button>
            </div>

            <label>
              邮箱
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.example"
                required
              />
            </label>

            {mode === "password" ? (
              <label>
                密码
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </label>
            ) : null}

            {error ? (
              <p className="login-error" role="alert">
                {error}
              </p>
            ) : null}
            {message ? (
              <p className="login-ok" role="status">
                {message}
              </p>
            ) : null}

            <button
              type="submit"
              className="btn primary login-cta"
              disabled={loading}
            >
              {loading
                ? "处理中…"
                : mode === "magic"
                  ? "发送登录链接"
                  : "登录"}
            </button>
          </form>
        )}

        <p className="login-foot muted">
          机边 USB/串口直连仅在插着烘豆机的电脑上进行；云端只同步已保存的曲线与业务记录。
        </p>
      </div>

      <style jsx>{`
        .login-shell {
          min-height: 100dvh;
          display: grid;
          place-items: center;
          padding: 1.5rem;
          background:
            radial-gradient(ellipse 80% 50% at 20% 0%, rgba(196, 122, 68, 0.18), transparent),
            radial-gradient(ellipse 60% 40% at 90% 100%, rgba(45, 74, 62, 0.12), transparent),
            var(--bg, #f7f3ec);
        }
        .login-panel {
          width: min(100%, 420px);
          display: flex;
          flex-direction: column;
          gap: 0.85rem;
        }
        .eyebrow {
          margin: 0;
          font-size: 0.75rem;
          letter-spacing: 0.14em;
          text-transform: uppercase;
          color: var(--accent, #8b5a2b);
          font-weight: 600;
        }
        h1 {
          margin: 0;
          font-size: clamp(1.75rem, 4vw, 2.25rem);
          font-family: var(--font-display, Georgia, serif);
          color: var(--ink, #1a1612);
          line-height: 1.15;
        }
        .login-lead {
          margin: 0;
          color: var(--muted, #5c5348);
          line-height: 1.5;
          font-size: 0.95rem;
        }
        .login-form,
        .login-notice {
          display: flex;
          flex-direction: column;
          gap: 0.85rem;
          margin-top: 0.5rem;
        }
        .mode-tabs {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 0.35rem;
          padding: 0.25rem;
          background: rgba(26, 22, 18, 0.06);
          border-radius: 10px;
        }
        .mode-tabs button {
          min-height: 44px;
          border: none;
          background: transparent;
          border-radius: 8px;
          font: inherit;
          cursor: pointer;
          color: var(--muted, #5c5348);
        }
        .mode-tabs button.active {
          background: var(--surface, #fff);
          color: var(--ink, #1a1612);
          font-weight: 600;
          box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
        }
        label {
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
          font-size: 0.875rem;
          font-weight: 500;
          color: var(--ink, #1a1612);
        }
        input {
          min-height: 44px;
          padding: 0.55rem 0.75rem;
          border: 1px solid rgba(26, 22, 18, 0.15);
          border-radius: 10px;
          font: inherit;
          background: var(--surface, #fff);
          color: var(--ink, #1a1612);
        }
        input:focus {
          outline: 2px solid var(--accent, #8b5a2b);
          outline-offset: 1px;
        }
        .login-cta {
          min-height: 48px;
          width: 100%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          border-radius: 10px;
          font-weight: 600;
          text-decoration: none;
          border: none;
          cursor: pointer;
          font: inherit;
        }
        .login-cta:disabled {
          opacity: 0.65;
          cursor: wait;
        }
        .login-error {
          margin: 0;
          padding: 0.65rem 0.75rem;
          border-radius: 8px;
          background: rgba(160, 40, 40, 0.08);
          color: #8a1f1f;
          font-size: 0.9rem;
        }
        .login-ok {
          margin: 0;
          padding: 0.65rem 0.75rem;
          border-radius: 8px;
          background: rgba(45, 74, 62, 0.1);
          color: #1e3d32;
          font-size: 0.9rem;
        }
        .login-foot {
          margin: 0.75rem 0 0;
          font-size: 0.8rem;
          line-height: 1.45;
        }
        .muted {
          color: var(--muted, #5c5348);
        }
        code {
          font-size: 0.8em;
          word-break: break-all;
        }
      `}</style>
    </main>
  );
}

function mapAuthError(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes("invalid login") || lower.includes("invalid credentials")) {
    return "邮箱或密码不正确";
  }
  if (lower.includes("email not confirmed")) {
    return "邮箱尚未确认，请先点击确认邮件";
  }
  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "尝试过于频繁，请稍后再试";
  }
  if (lower.includes("user not found")) {
    return "账号不存在，请联系工作室管理员开通";
  }
  return raw || "登录失败";
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main
          style={{
            minHeight: "100dvh",
            display: "grid",
            placeItems: "center",
            padding: "1.5rem",
          }}
        >
          <p>加载登录页…</p>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
