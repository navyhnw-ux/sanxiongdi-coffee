import Link from "next/link";
import { redirect } from "next/navigation";
import { safeLoginDestination } from "@/lib/login-flow";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

async function verifyEmail(form: FormData) {
  "use server";
  const hash = form.get("token");
  const requested = form.get("next");
  const next = safeLoginDestination(typeof requested === "string" ? requested : null);
  const retry = `/auth/verify?invalid=1&next=${encodeURIComponent(next)}`;
  if (!isSupabaseConfigured() || typeof hash !== "string" || !/^[a-zA-Z0-9_-]{16,256}$/.test(hash)) {
    redirect(retry);
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: hash, type: "email" }).catch(() => ({ error: true }));
  if (error) redirect(retry);
  redirect(next);
}

export default async function VerifyEmailPage({ searchParams }: {
  searchParams: Promise<{ token_hash?: string; next?: string; invalid?: string; code?: string }>;
}) {
  const params = await searchParams;
  const next = safeLoginDestination(typeof params.next === "string" ? params.next : null);
  if (typeof params.code === "string") {
    redirect(`/auth/callback?code=${encodeURIComponent(params.code)}&next=${encodeURIComponent(next)}`);
  }
  const valid = typeof params.token_hash === "string" && /^[a-zA-Z0-9_-]{16,256}$/.test(params.token_hash);
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <section className="w-full max-w-sm space-y-4 border bg-bg-elevated p-6">
        <h1 className="text-xl font-semibold">验证邮箱</h1>
        {valid && !params.invalid ? (
          <form action={verifyEmail} className="space-y-4">
            <p>请确认此邮箱用于登录三兄弟咖啡 OS。</p>
            <input type="hidden" name="token" value={params.token_hash} />
            <input type="hidden" name="next" value={next} />
            <button className="min-h-11 rounded bg-primary px-4 text-text-on-primary">确认邮箱</button>
          </form>
        ) : (
          <p role="alert">验证链接已过期、已使用或无效。请返回登录。若邮箱尚未验证，可在登录页重新发送验证邮件。</p>
        )}
        <Link className="underline" href={`/login?next=${encodeURIComponent(next)}`}>返回登录</Link>
      </section>
    </main>
  );
}
