import Link from "next/link";
import { redirect } from "next/navigation";
import { safeAuthDestination } from "@/lib/auth-destination";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

async function verifyEmail(form: FormData) {
  "use server";
  const hash = form.get("token");
  if (!isSupabaseConfigured() || typeof hash !== "string" || !/^[a-zA-Z0-9_-]{16,256}$/.test(hash)) {
    redirect("/auth/verify?invalid=1");
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.verifyOtp({ token_hash: hash, type: "email" });
  if (error) redirect("/auth/verify?invalid=1");
  const next = form.get("next");
  redirect(safeAuthDestination(typeof next === "string" ? next : null));
}

export default async function VerifyEmailPage({ searchParams }: {
  searchParams: Promise<{ token_hash?: string; next?: string; invalid?: string; code?: string }>;
}) {
  const params = await searchParams;
  const next = safeAuthDestination(params.next);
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
          <p role="alert">验证链接已过期、已使用或无效。请返回登录或重新注册。</p>
        )}
        <Link className="underline" href="/login">返回登录</Link>
      </section>
    </main>
  );
}
