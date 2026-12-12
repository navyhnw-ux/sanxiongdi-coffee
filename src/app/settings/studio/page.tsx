import { StudioLifecycle } from "@/components/settings/studio-lifecycle";
import Link from "next/link";
import { WorkbenchStudioPicker } from "@/components/workbench/workbench-studio-picker";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { buttonVariants } from "@/components/ui/button";
import { Toolbar } from "@/components/ui/toolbar";
import { cn } from "@/lib/utils";
import { STUDIO_MEMBERSHIP_PATH } from "@/lib/studio-membership-client";

export default function StudioSettingsPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-5">
      <Toolbar title="工作室" description="成员与会员权限" />
      {isSupabaseConfigured() && <WorkbenchStudioPicker autoSelect={false} />}
      <nav className="flex flex-wrap gap-4 text-sm">
        <Link className="underline" href="/settings/studio/select">切换工作室</Link>
        <Link className="underline" href="/settings/account">个人中心</Link>
      </nav>
      <ul className="divide-y divide-border border border-border">
        <li>
          <Link
            href="/settings/studio/members"
            className="flex min-h-12 items-center justify-between px-3 text-sm text-foreground hover:bg-bg-subtle"
          >
            成员管理
            <span className="text-text-tertiary">→</span>
          </Link>
        </li>
        <li>
          <Link
            href={STUDIO_MEMBERSHIP_PATH}
            className="flex min-h-12 items-center justify-between px-3 text-sm text-foreground hover:bg-bg-subtle"
          >
            会员与升级
            <span className="text-text-tertiary">→</span>
          </Link>
        </li>
        <li>
          <Link
            href="/settings/sync"
            className="flex min-h-12 items-center justify-between px-3 text-sm text-foreground hover:bg-bg-subtle"
          >
            数据同步
            <span className="text-text-tertiary">→</span>
          </Link>
        </li>
      </ul>
      <StudioLifecycle />
      <Link
        href="/welcome"
        className={cn(
          buttonVariants({ variant: "outline", size: "lg" }),
          "min-h-11 w-fit",
        )}
      >
        打开欢迎页 / 入门清单
      </Link>
    </div>
  );
}
