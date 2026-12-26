import Link from "next/link";
import { redirect } from "next/navigation";
import { emailLoginPath, emailReturnReason, loginHref, safeLoginDestination, verificationDestination } from "@/lib/login-flow";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

async function verifyEmail(form: FormData) {
  "use server";
  const hash = form.get("token");
  const requested = form.get("next");
  const next = safeLoginDestination(typeof requested === "string" ? requested : null);
  if (!isSupabaseConfigured()) redirect(emailLoginPath(next, "unavailable"));
  if (typeof hash !== "string" || !/^[a-zA-Z0-9_-]{16,256}$/.test(hash)) {
    redirect(emailLoginPath(next, "password"));
  }
  const result = await createServerSupabaseClient()
    .then((supabase) => supabase.auth.verifyOtp({ token_hash: hash, type: "email" }))
    .catch(() => null);
  if (!result) redirect(emailLoginPath(next, "unavailable"));
  if (result.error || !result.data?.session) {
    redirect(emailLoginPath(next, emailReturnReason(result.error?.code, result.error?.status)));
  }
  redirect(next);
}

export default async function VerifyEmailPage({ searchParams }: {
  searchParams: Promise<{ token_hash?: string; next?: string; invalid?: string; redirect_to?: string; code?: string; error?: string; error_code?: string }>;
}) {
  const params = await searchParams;
  const next = verificationDestination(params.next, params.redirect_to);
  if (params.error || params.error_code || params.invalid) {
    redirect(emailLoginPath(next, emailReturnReason(params.error_code)));
  }
  if (typeof params.code === "string" && params.code) {
    redirect(`/auth/callback?code=${encodeURIComponent(params.code)}&next=${encodeURIComponent(next)}`);
  }
  const valid = typeof params.token_hash === "string" && /^[a-zA-Z0-9_-]{16,256}$/.test(params.token_hash);
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <section className="w-full max-w-sm space-y-4 border bg-bg-elevated p-6">
        <h1 className="text-xl font-semibold">验证邮箱</h1>
        {valid ? (
          <form action={verifyEmail} className="space-y-4">
            <p>点击下方按钮完成邮箱验证并登录三兄弟咖啡 OS。</p>
            <input type="hidden" name="token" value={params.token_hash} />
            <input type="hidden" name="next" value={next} />
            <button className="min-h-11 rounded bg-primary px-4 text-text-on-primary">确认邮箱</button>
          </form>
        ) : (
          <p role="alert">没有找到完整的验证信息。如果已点击过验证邮件，请先用注册时设置的密码登录。</p>
        )}
        <div className="flex flex-wrap gap-4 text-sm">
          <Link className="underline" href={loginHref(next, "verify")}>使用邮件验证码</Link>
          <Link className="underline" href={loginHref(next, "password")}>使用密码登录</Link>
        </div>
      </section>
    </main>
  );
}
