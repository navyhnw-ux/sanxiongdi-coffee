"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { buttonVariants } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { cn } from "@/lib/utils";

const ONBOARDING_KEY = "sx_onboarding_v1";

type ChecklistItem = {
  id: string;
  label: string;
  href: string;
  done?: boolean;
};

const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: "studio", label: "创建或加入工作室", href: "/settings/studio" },
  { id: "invite", label: "邀请成员", href: "/settings/studio/members" },
  { id: "machine", label: "登记烘豆机", href: "/production/machines" },
  { id: "green", label: "导入首批生豆", href: "/inventory/receipts/new" },
  { id: "curve", label: "接入 Cropster / Artisan 曲线导入", href: "/production/roasts" },
];

type OnboardingState = {
  seenLogin: boolean;
  done: string[];
};

function readOnboarding(): OnboardingState {
  if (typeof window === "undefined") return { seenLogin: false, done: [] };
  try {
    const raw = localStorage.getItem(ONBOARDING_KEY);
    if (!raw) return { seenLogin: false, done: [] };
    const parsed = JSON.parse(raw) as Partial<OnboardingState>;
    return {
      seenLogin: Boolean(parsed.seenLogin),
      done: Array.isArray(parsed.done) ? parsed.done : [],
    };
  } catch {
    return { seenLogin: false, done: [] };
  }
}

let cached = readOnboarding();
const listeners = new Set<() => void>();

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function getSnapshot() {
  return cached;
}

function getServerSnapshot(): OnboardingState {
  return { seenLogin: false, done: [] };
}

function writeOnboarding(next: OnboardingState) {
  cached = next;
  try {
    localStorage.setItem(ONBOARDING_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  listeners.forEach((l) => l());
}

export default function WelcomePage() {
  const configured = isSupabaseConfigured();
  const onboarding = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  const checklist = DEFAULT_CHECKLIST.map((i) => ({
    ...i,
    done: onboarding.done.includes(i.id),
  }));

  function toggleDone(id: string) {
    const done = onboarding.done.includes(id)
      ? onboarding.done.filter((x) => x !== id)
      : [...onboarding.done, id];
    writeOnboarding({ seenLogin: true, done });
  }

  function markSeenLogin() {
    writeOnboarding({ ...onboarding, seenLogin: true });
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10 md:px-6">
      <div className="w-full max-w-lg space-y-6">
        <div className="border border-border bg-bg-elevated p-6 md:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary">
            烘焙台账
          </p>
          <h1 className="mt-2 text-[28px] font-semibold tracking-tight text-foreground md:text-[32px]">
            三兄弟咖啡
          </h1>
          <p className="mt-2 text-[15px] leading-relaxed text-text-secondary">
            工作室共用的生豆台账、烘焙曲线与杯测记录。
          </p>

          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <Link
              href="/login"
              className={cn(
                buttonVariants({ size: "lg" }),
                "min-h-11 flex-1 rounded-md bg-primary text-base font-semibold text-text-on-primary hover:bg-primary-hover",
              )}
              onClick={markSeenLogin}
            >
              登录
            </Link>
            {!configured ? (
              <Link
                href="/"
                className={cn(
                  buttonVariants({ variant: "outline", size: "lg" }),
                  "min-h-11 flex-1 rounded-md text-base",
                )}
                onClick={markSeenLogin}
              >
                本地预览
              </Link>
            ) : null}
          </div>

          {!configured ? (
            <p className="mt-4 text-xs text-text-tertiary">
              未配置云端凭据时走本地 SQLite，可先预览界面。
            </p>
          ) : null}
        </div>

        {onboarding.seenLogin ? (
          <section
            className="border border-border bg-bg-elevated p-5 md:p-6"
            aria-labelledby="onboarding"
          >
            <div className="flex items-center justify-between gap-2">
              <h2
                id="onboarding"
                className="text-base font-semibold text-foreground"
              >
                开始设置
              </h2>
              <StatusChip
                label={`${checklist.filter((i) => i.done).length}/${checklist.length}`}
                tone="neutral"
              />
            </div>
            <ul className="mt-3 divide-y divide-border border border-border">
              {checklist.map((item) => (
                <li
                  key={item.id}
                  className="flex min-h-12 items-center gap-3 px-3 py-2"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(item.done)}
                    onChange={() => toggleDone(item.id)}
                    className="size-4"
                    aria-label={item.label}
                  />
                  <Link
                    href={item.href}
                    className={cn(
                      "flex-1 text-[15px] text-foreground hover:underline md:text-sm",
                      item.done && "text-text-tertiary line-through",
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
}
