import Link from "next/link";
import { redirect } from "next/navigation";
import { emailLoginPath, emailReturnReason, loginHref, safeLoginDestination, verificationDestination } from "@/lib/login-flow";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

function credential(hash: unknown, code: unknown) {
  if (hash != null && code != null) return null;
  if (typeof hash === "string" && /^[a-zA-Z0-9_-]{16,256}$/.test(hash)) return { name: "token", value: hash };
  if (typeof code === "string" && /^[a-zA-Z0-9_-]{16,256}$/.test(code)) return { name: "code", value: code };
  return null;
}

async function verifyEmail(form: FormData) {
  "use server";
  const proof = credential(form.get("token"), form.get("code"));
  const requested = form.get("next");
  const next = safeLoginDestination(typeof requested === "string" ? requested : null);
  if (!isSupabaseConfigured()) redirect(emailLoginPath(next, "unavailable"));
  if (!proof || form.getAll(proof.name).length !== 1) {
    redirect(emailLoginPath(next, "password"));
  }
  const result = await createServerSupabaseClient()
    .then(async ({ auth }) => {
      const { error, data } = proof.name === "code"
        ? await auth.exchangeCodeForSession(proof.value)
        : await auth.verifyOtp({ token_hash: proof.value, type: "email" });
      return { error, data };
    })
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
  // Even a legacy PKCE return must wait for a human action, not a scanner GET.
  const proof = credential(params.token_hash, params.code);
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <section className="w-full max-w-sm space-y-4 border bg-bg-elevated p-6">
        <h1 className="text-xl font-semibold">验证邮箱</h1>
        {proof ? (
          <form action={verifyEmail} className="space-y-4">
            <p>点击下方按钮完成邮箱验证并登录三兄弟咖啡 OS。</p>
            <input type="hidden" name={proof.name} value={proof.value} />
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
