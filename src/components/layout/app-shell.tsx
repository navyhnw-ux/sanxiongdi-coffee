"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { primaryNav } from "./nav-items";
import { demoStudio } from "@/data/demo";
import { formatDateZh } from "@/lib/format";

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl">
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex">
        <div className="border-b border-sidebar-border px-5 py-6">
          <p className="font-display text-2xl tracking-tight text-sidebar-primary">
            三兄弟咖啡
          </p>
          <p className="mt-1 text-xs text-sidebar-foreground/70">
            烘焙一体化管理
          </p>
        </div>
        <nav className="flex flex-1 flex-col gap-1 p-3" aria-label="主导航">
          {primaryNav.map((item) => {
            const active = isActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm transition-colors",
                  active
                    ? "bg-sidebar-accent text-sidebar-accent-foreground"
                    : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
                )}
              >
                <Icon className="size-4" aria-hidden />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-sidebar-border px-4 py-4 text-xs text-sidebar-foreground/70">
          Sprint 4 · 杯测与实验
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 border-b border-border/80 bg-surface/90 px-4 py-3 backdrop-blur-md md:px-6">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 md:hidden">
              <p className="font-display text-xl text-brand-ink">三兄弟咖啡</p>
              <p className="truncate text-xs text-muted-foreground">
                {formatDateZh()} · {demoStudio.name}
              </p>
            </div>
            <div className="hidden min-w-0 md:block">
              <p className="text-sm text-muted-foreground">
                {formatDateZh()} · {demoStudio.name}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                className="inline-flex size-11 items-center justify-center rounded-md border border-border bg-card text-muted-foreground transition hover:bg-muted"
                aria-label="搜索"
              >
                <Search className="size-4" />
              </button>
              <div
                className="flex size-11 items-center justify-center rounded-md bg-primary text-sm font-medium text-primary-foreground"
                aria-hidden
              >
                三
              </div>
            </div>
          </div>
        </header>

        {/* 移动端为 fixed 底栏预留高度（min-h-14 + 余量 + 安全区）；scroll-padding 保证锚点/聚焦滚动不被挡住 */}
        <main className="flex-1 px-4 py-5 pb-[calc(4.5rem+1.75rem+env(safe-area-inset-bottom,0px))] [scroll-padding-bottom:calc(4.5rem+1.75rem+env(safe-area-inset-bottom,0px))] md:px-6 md:py-6 md:pb-6 md:[scroll-padding-bottom:0]">
          {children}
        </main>

        {/* fixed 仅用于壳层底栏，主内容仍为 flex 流式布局 */}
        <nav
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur-md md:hidden"
          aria-label="底部导航"
        >
          <ul className="mx-auto grid max-w-lg grid-cols-4">
            {primaryNav.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={cn(
                      "flex min-h-14 flex-col items-center justify-center gap-1 text-[11px] transition-colors",
                      active
                        ? "text-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Icon
                      className={cn("size-5", active && "animate-soft-pulse")}
                      aria-hidden
                    />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}
