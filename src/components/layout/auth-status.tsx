"use client";

import { useEffect, useState } from "react";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

export function AuthStatus() {
  const configured = isSupabaseConfigured();
  const [email, setEmail] = useState<string | null>(null);
  const [ready, setReady] = useState(!configured);

  useEffect(() => {
    if (!configured) return;
    let cancelled = false;
    (async () => {
      try {
        const supabase = createBrowserSupabaseClient();
        const { data } = await supabase.auth.getUser();
        if (!cancelled) {
          setEmail(data.user?.email ?? null);
          setReady(true);
        }
      } catch {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [configured]);

  if (!configured) {
    return (
      <span className="hidden text-xs text-text-tertiary sm:inline">
        离线预览
      </span>
    );
  }

  if (!ready) {
    return (
      <span className="text-xs text-text-tertiary" aria-live="polite">
        会话…
      </span>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span
        className="hidden max-w-[10rem] truncate text-xs text-text-tertiary sm:inline"
        title={email ?? undefined}
      >
        {email ?? "已登录"}
      </span>
      <form action="/auth/logout" method="post">
        <button
          type="submit"
          className="inline-flex min-h-11 items-center rounded-md border border-border px-3 text-xs text-text-secondary transition hover:bg-bg-subtle hover:text-foreground"
        >
          退出
        </button>
      </form>
    </div>
  );
}
