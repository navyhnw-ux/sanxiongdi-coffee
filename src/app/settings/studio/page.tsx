import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Toolbar } from "@/components/ui/toolbar";
import { cn } from "@/lib/utils";

export default function StudioSettingsPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 px-4 py-5 md:px-6">
      <Toolbar title="工作室" description="成员与权限" />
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
            href="/settings/sync"
            className="flex min-h-12 items-center justify-between px-3 text-sm text-foreground hover:bg-bg-subtle"
          >
            数据同步
            <span className="text-text-tertiary">→</span>
          </Link>
        </li>
      </ul>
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
