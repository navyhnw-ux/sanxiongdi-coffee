"use client";

import { isSupabaseConfigured } from "@/lib/supabase/env";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  findActiveGroup,
  mobileMoreIcon,
  mobilePrimaryTabs,
  navGroups,
  type NavGroup,
  type NavLeaf,
} from "./nav-items";
import { isPrimaryTabActive, resolveActiveNavHref } from "@/lib/nav-ia";
import { isSidebarGroupOpen, togglePeekedOpen } from "@/lib/nav-sidebar";
import { scrollActiveSidebarLeafIntoView } from "@/lib/sidebar-scroll";
import { formatDateZh } from "@/lib/format";
import { AuthStatus } from "./auth-status";
import { OfflineIndicator } from "./offline-indicator";
import { StudioMembershipNotice, StudioMembershipProvider } from "./studio-membership-context";
import {
  canReadRecipeDetails,
  type StudioRole,
} from "@/lib/studio-roles";

type StudioHeaderCtx = {
  label: string;
  isDemo: boolean;
  href?: string;
};

const RECIPE_HREFS = new Set([
  "/production/recipes",
  "/production/blends",
  "/production/packaging",
]);

function filterGroupsForRole(groups: NavGroup[], role: StudioRole): NavGroup[] {
  if (canReadRecipeDetails(role)) return groups;
  return groups.map((g) => {
    if (g.id !== "production") return g;
    return {
      ...g,
      items: g.items.filter((item) => !RECIPE_HREFS.has(item.href)),
    };
  });
}

/** 可滚动分组叶列表：打开时把当前激活项滚入可视区并明确高亮 */
function SidebarGroupLeafList({
  groupId,
  items,
  pathname,
  activeHref,
}: {
  groupId: string;
  items: NavLeaf[];
  pathname: string;
  /** 全导航唯一激活叶（跨分组最长匹配） */
  activeHref: string | undefined;
}) {
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    scrollActiveSidebarLeafIntoView(listRef.current);
  }, [pathname, groupId, items]);

  return (
    <ul
      ref={listRef}
      className="mt-0.5 max-h-[min(40vh,22rem)] space-y-0.5 overflow-y-auto pl-1"
      data-sidebar-group={groupId}
    >
      {items.map((item) => {
        const active = item.href === activeHref;
        const ItemIcon = item.icon;
        return (
          <li key={`${groupId}-${item.href}-${item.label}`}>
            <Link
              href={item.href}
              data-sidebar-leaf-active={active ? "true" : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-md px-2.5 text-sm transition-colors",
                active
                  ? "border-l-2 border-sidebar-primary bg-sidebar-active font-medium text-sidebar-accent-foreground"
                  : "border-l-2 border-transparent text-sidebar-foreground/80 hover:bg-sidebar-hover hover:text-sidebar-accent-foreground",
              )}
            >
              {ItemIcon ? (
                <ItemIcon className="size-3.5 opacity-80" aria-hidden />
              ) : null}
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  /** 非激活组的手动 Peek；激活组始终展开 */
  const [peekedOpen, setPeekedOpen] = useState<Record<string, boolean>>({});
  const [moreOpen, setMoreOpen] = useState(false);
  const [role, setRole] = useState<StudioRole>(() => isSupabaseConfigured() ? "viewer" : "owner");
  const [studioCtx, setStudioCtx] = useState<StudioHeaderCtx>({
    // UI V2：本地模式是本机真实台账，不是演示填充（与首页「离线台账」一致）
    label: isSupabaseConfigured() ? "正在读取工作室…" : "离线台账",
    isDemo: false,
  });
  const activeGroup = useMemo(() => findActiveGroup(pathname), [pathname]);
  const activeNavHref = useMemo(
    () => resolveActiveNavHref(pathname, navGroups),
    [pathname],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [membersRes, syncRes] = await Promise.all([
          fetch("/api/studio/members"),
          fetch("/api/studio/sync"),
        ]);
        const membersJson = await membersRes.json();
        const syncJson = await syncRes.json();
        if (cancelled) return;

        if (membersJson.ok && membersJson.value?.studio?.role) {
          setRole(membersJson.value.studio.role as StudioRole);
        }

        if (syncJson.ok && syncJson.value) {
          const v = syncJson.value as {
            mode?: string;
            studioName?: string | null;
            studioId?: string | null;
          };
          if (v.mode === "local") {
            setStudioCtx({ label: "离线台账", isDemo: false });
          } else if (v.studioName) {
            setStudioCtx({ label: v.studioName, isDemo: false, href: "/settings/studio/select" });
          } else {
            setStudioCtx({
              label: "未选择工作室",
              isDemo: false,
              href: "/settings/studio/select",
            });
          }
        }
      } catch {
        if (!cancelled && isSupabaseConfigured()) setStudioCtx({
          label: "无法读取工作室", isDemo: false, href: "/settings/studio/select",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const visibleGroups = useMemo(
    () => filterGroupsForRole(navGroups, role),
    [role],
  );
  const primaryGroups = useMemo(
    () => visibleGroups.filter((g) => !g.secondary),
    [visibleGroups],
  );
  const secondaryGroups = useMemo(
    () => visibleGroups.filter((g) => g.secondary),
    [visibleGroups],
  );

  function toggleGroup(id: string) {
    setPeekedOpen((prev) => togglePeekedOpen(id, activeGroup?.id, prev));
  }

  const MoreIcon = mobileMoreIcon;
  const moreActive =
    moreOpen ||
    (!!activeGroup &&
      !mobilePrimaryTabs.some((g) => g.id === activeGroup.id));

  const studioLine = (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span className="truncate">
        {formatDateZh()} ·{" "}
        {studioCtx.href ? (
          <Link href={studioCtx.href} className="underline-offset-2 hover:underline">
            {studioCtx.label}
          </Link>
        ) : (
          studioCtx.label
        )}
      </span>
      {studioCtx.isDemo ? (
        <span className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] font-medium text-text-tertiary">
          演示
        </span>
      ) : null}
    </span>
  );

  return (
    <div className="mx-auto flex min-h-dvh w-full min-w-0 max-w-[1440px]">
      <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex">
        <div className="border-b border-sidebar-border px-4 py-5">
          <p className="text-lg font-semibold tracking-tight text-sidebar-primary">
            三兄弟咖啡
          </p>
          <p className="mt-0.5 text-xs text-sidebar-foreground/70">
            烘焙工作室管理
          </p>
        </div>
        <nav
          className="flex flex-1 flex-col gap-1 overflow-y-auto p-2"
          aria-label="主导航"
        >
          {primaryGroups.map((group) => {
            const GroupIcon = group.icon;
            const isWorkbench = group.id === "workbench";
            const isOpen = isSidebarGroupOpen(
              group.id,
              activeGroup?.id,
              peekedOpen,
            );
            const groupActive = activeGroup?.id === group.id;

            if (isWorkbench) {
              return (
                <div key={group.id} className="mb-1">
                  <Link
                    href={group.href}
                    className={cn(
                      "flex min-h-11 w-full items-center gap-2 rounded-md px-2.5 text-sm font-medium transition-colors",
                      groupActive
                        ? "bg-sidebar-active text-sidebar-accent-foreground"
                        : "text-sidebar-foreground/85 hover:bg-sidebar-hover",
                    )}
                  >
                    <GroupIcon className="size-3.5 shrink-0" aria-hidden />
                    {group.label}
                  </Link>
                </div>
              );
            }

            return (
              <div key={group.id} className="mb-1">
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className={cn(
                    "flex w-full min-h-11 items-center gap-2 rounded-md px-2.5 text-left text-xs font-semibold uppercase tracking-wide transition-colors",
                    groupActive
                      ? "bg-sidebar-active text-sidebar-accent-foreground"
                      : "text-sidebar-foreground/75 hover:bg-sidebar-hover",
                  )}
                  aria-expanded={isOpen}
                >
                  <GroupIcon className="size-3.5 shrink-0" aria-hidden />
                  <span className="flex-1">{group.label}</span>
                  <ChevronDown
                    className={cn(
                      "size-3.5 transition-transform",
                      !isOpen && "-rotate-90",
                    )}
                    aria-hidden
                  />
                </button>
                {isOpen ? (
                  <SidebarGroupLeafList
                    groupId={group.id}
                    items={group.items}
                    pathname={pathname}
                    activeHref={activeNavHref}
                  />
                ) : null}
              </div>
            );
          })}
        </nav>
        <div className="border-t border-sidebar-border p-2">
          {secondaryGroups.map((group) => (
            <div key={group.id}>
              <p className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-sidebar-foreground/55">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = item.href === activeNavHref;
                  return (
                    <li key={`sec-${item.href}`}>
                      <Link
                        href={item.href}
                        data-sidebar-leaf-active={active ? "true" : undefined}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex min-h-11 items-center gap-2 rounded-md px-2.5 text-sm transition-colors",
                          active
                            ? "bg-sidebar-active font-medium text-sidebar-accent-foreground"
                            : "text-sidebar-foreground/75 hover:bg-sidebar-hover",
                        )}
                      >
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          <p className="mt-2 px-2.5 text-[10px] text-sidebar-foreground/55">
            机边只读 · 不下发控制指令
          </p>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col bg-background">
        <header className="sticky top-0 z-20 border-b border-border bg-bg-elevated px-4 py-2.5 md:px-6">
          <div className="flex min-w-0 items-center justify-between gap-3">
            <div className="min-w-0 lg:hidden">
              <p className="text-base font-semibold text-foreground">
                三兄弟咖啡
              </p>
              <p className="truncate text-xs text-text-tertiary">{studioLine}</p>
            </div>
            <div className="hidden min-w-0 text-sm text-text-secondary lg:block">
              {studioLine}
            </div>
            <div className="flex items-center gap-2">
              <OfflineIndicator />
              <AuthStatus />
              <Link
                href={isSupabaseConfigured() ? "/settings/account" : "/login"}
                className="inline-flex min-h-11 items-center rounded-md border border-border bg-bg-elevated px-3 text-sm text-text-secondary transition hover:bg-bg-subtle"
              >
                账号
              </Link>
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 px-4 pt-4 pb-[var(--mobile-bottom-nav-clearance)] lg:px-6 lg:pt-6 lg:pb-6">
          <StudioMembershipProvider>
            <StudioMembershipNotice />
            {children}
          </StudioMembershipProvider>
        </main>

        <nav
          className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-bg-elevated pb-[env(safe-area-inset-bottom,0px)] lg:hidden"
          aria-label="底部导航"
        >
          <ul className="mx-auto grid max-w-lg grid-cols-5">
            {mobilePrimaryTabs.map((group) => {
              const active =
                !moreOpen &&
                isPrimaryTabActive(
                  pathname,
                  group.id,
                  group.href,
                  activeGroup?.id,
                );
              const Icon = group.icon;
              return (
                <li key={group.id}>
                  <Link
                    href={group.href}
                    onClick={() => setMoreOpen(false)}
                    className={cn(
                      "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors",
                      active
                        ? "font-medium text-primary"
                        : "text-text-tertiary hover:text-foreground",
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                    {group.label}
                  </Link>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                className={cn(
                  "flex w-full min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] transition-colors",
                  moreActive
                    ? "font-medium text-primary"
                    : "text-text-tertiary hover:text-foreground",
                )}
                aria-expanded={moreOpen}
                aria-controls="mobile-more-sheet"
              >
                <MoreIcon className="size-5" aria-hidden />
                更多
              </button>
            </li>
          </ul>
        </nav>

        {moreOpen ? (
          <div
            className="fixed inset-0 z-40 flex flex-col justify-end bg-foreground/30 lg:hidden"
            role="presentation"
            onClick={() => setMoreOpen(false)}
          >
            <div
              id="mobile-more-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="更多导航"
              className="max-h-[70dvh] overflow-y-auto rounded-t-lg border border-border bg-bg-elevated pb-[calc(env(safe-area-inset-bottom,0px)+4.5rem)] shadow-lg"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <p className="text-sm font-semibold text-foreground">更多</p>
                <button
                  type="button"
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-text-secondary"
                  onClick={() => setMoreOpen(false)}
                  aria-label="关闭"
                >
                  <X className="size-4" />
                </button>
              </div>
              <div className="space-y-4 p-4">
                {[...primaryGroups, ...secondaryGroups]
                  .filter((g) => g.id !== "workbench")
                  .map((group) => (
                    <div key={group.id}>
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-text-tertiary">
                        {group.label}
                      </p>
                      <ul className="divide-y divide-border rounded-md border border-border">
                        {group.items.map((item) => (
                          <li key={`${group.id}-more-${item.href}`}>
                            <Link
                              href={item.href}
                              onClick={() => setMoreOpen(false)}
                              aria-current={
                                item.href === activeNavHref ? "page" : undefined
                              }
                              className={cn(
                                "flex min-h-11 items-center px-3 text-[15px] text-foreground hover:bg-bg-subtle",
                                item.href === activeNavHref &&
                                  "bg-bg-subtle font-medium",
                              )}
                            >
                              {item.label}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
