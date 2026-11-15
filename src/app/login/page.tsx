"use client";

import { FormEvent, Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { cn } from "@/lib/utils";

type Mode = "password" | "magic";

/** 相对 #F7F3EC 背景的 AA 正文色（≥4.5:1） */
const ink = "text-[#1A1612]";
const body = "text-[#3D342C]";
const brand = "text-[#5C3A1E]";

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
    <main
      className={cn(
        "grid min-h-dvh place-items-center px-6 py-10",
        "bg-[radial-gradient(ellipse_80%_50%_at_20%_0%,rgba(196,122,68,0.14),transparent),radial-gradient(ellipse_60%_40%_at_90%_100%,rgba(45,74,62,0.1),transparent),#F7F3EC]",
      )}
    >
      <div className="flex w-full max-w-[420px] flex-col gap-3.5">
        <p
          className={cn(
            "m-0 text-xs font-bold tracking-[0.14em] uppercase",
            brand,
          )}
        >
          COFFEE LAB OS
        </p>
        <h1
          className={cn(
            "m-0 font-display text-[clamp(1.75rem,4vw,2.25rem)] leading-tight",
            ink,
          )}
        >
          工作室登录
        </h1>
        <p className={cn("m-0 text-[0.95rem] leading-relaxed", body)}>
          {configured
            ? "使用工作室账号登录后，电脑与手机共享同一套库存、曲线与生产数据。"
            : "当前未配置云端凭据，业务数据走本地 SQLite；配置后即可跨设备同步。"}
        </p>

        {!configured ? (
          <div className="mt-2 flex flex-col gap-3.5" role="status">
            <p className={cn("m-0 text-base font-semibold", ink)}>
              本地预览模式
            </p>
            <p className={cn("m-0 text-[0.95rem] leading-relaxed", body)}>
              设置{" "}
              <code className="rounded bg-black/10 px-1.5 py-0.5 text-[0.85em] text-[#1A1612]">
                NEXT_PUBLIC_SUPABASE_URL
              </code>{" "}
              与可发布密钥后刷新即可启用邮箱登录。
            </p>
            <Link
              href="/"
              className={cn(
                buttonVariants({ size: "lg" }),
                "min-h-11 w-full text-base font-semibold",
              )}
            >
              进入工作台
            </Link>
          </div>
        ) : (
          <form className="mt-2 flex flex-col gap-3.5" onSubmit={onSubmit} noValidate>
            <div
              className="grid grid-cols-2 gap-1 rounded-[10px] bg-black/[0.08] p-1"
              role="tablist"
              aria-label="登录方式"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "password"}
                className={cn(
                  "min-h-11 cursor-pointer rounded-lg border-0 bg-transparent font-inherit",
                  body,
                  mode === "password" &&
                    "bg-white font-semibold text-[#1A1612] shadow-sm",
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
                  "min-h-11 cursor-pointer rounded-lg border-0 bg-transparent font-inherit",
                  body,
                  mode === "magic" &&
                    "bg-white font-semibold text-[#1A1612] shadow-sm",
                )}
                onClick={() => setMode("magic")}
              >
                邮箱链接
              </button>
            </div>

            <label className={cn("flex flex-col gap-1.5 text-sm font-semibold", ink)}>
              邮箱
              <input
                type="email"
                autoComplete="email"
                inputMode="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@studio.example"
                required
                className="min-h-11 rounded-[10px] border border-black/25 bg-white px-3 font-inherit text-[#1A1612] placeholder:text-[#5C5348] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#5C3A1E]"
              />
            </label>

            {mode === "password" ? (
              <label className={cn("flex flex-col gap-1.5 text-sm font-semibold", ink)}>
                密码
                <input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  className="min-h-11 rounded-[10px] border border-black/25 bg-white px-3 font-inherit text-[#1A1612] placeholder:text-[#5C5348] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#5C3A1E]"
                />
              </label>
            ) : null}

            {error ? (
              <p
                className="m-0 rounded-lg bg-red-900/10 px-3 py-2.5 text-[0.9rem] text-[#7A1A1A]"
                role="alert"
              >
                {error}
              </p>
            ) : null}
            {message ? (
              <p
                className="m-0 rounded-lg bg-[#2D4A3E]/15 px-3 py-2.5 text-[0.9rem] text-[#1A3229]"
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
                "min-h-11 w-full text-base font-semibold",
              )}
            >
              {loading
                ? "处理中…"
                : mode === "magic"
                  ? "发送登录链接"
                  : "登录"}
            </button>
          </form>
        )}

        <p className={cn("mt-3 mb-0 text-sm leading-relaxed", body)}>
          机边 USB/串口直连仅在插着烘豆机的电脑上进行；云端只同步已保存的曲线与业务记录。
        </p>
      </div>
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
        <main className="grid min-h-dvh place-items-center bg-[#F7F3EC] px-6 py-10 text-[#1A1612]">
          <p>加载登录页…</p>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
