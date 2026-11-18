/**
 * 一级信息架构（PRD V2.2 / UI 任务书 §4）
 * 纯函数：激活判定、底栏分组，供 AppShell 与单测共用。
 */

export type PrimaryNavId = "workbench" | "production" | "inventory" | "commerce";

export function isExactHome(pathname: string): boolean {
  return pathname === "/";
}

/** 叶链接是否激活：首页仅精确匹配，其余前缀匹配 */
export function isNavLeafActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/**
 * 全导航唯一激活叶：跨所有分组取最长前缀匹配，保证侧栏/更多面板同一时刻只高亮一项。
 * 例：/production/roasts/new 只高亮「新建烘焙」，不再同时高亮「烘焙批次」；
 * /settings/studio/members 只高亮「成员」。
 */
export function resolveActiveNavHref(
  pathname: string,
  groups: Array<{ items: Array<{ href: string }> }>,
): string | undefined {
  let best: string | undefined;
  for (const group of groups) {
    for (const item of group.items) {
      if (!isNavLeafActive(pathname, item.href)) continue;
      if (!best || item.href.length > best.length) best = item.href;
    }
  }
  return best;
}

/**
 * 解析当前一级入口。优先最长匹配叶链接所属组；
 * `/` 只归属工作台。
 */
export function resolvePrimaryNavId(
  pathname: string,
  groups: Array<{ id: string; items: Array<{ href: string }> }>,
): string | undefined {
  if (isExactHome(pathname)) return "workbench";

  let best: { id: string; len: number } | undefined;
  for (const group of groups) {
    if (group.id === "workbench") continue;
    for (const item of group.items) {
      if (!isNavLeafActive(pathname, item.href)) continue;
      const len = item.href.length;
      if (!best || len > best.len) best = { id: group.id, len };
    }
  }
  return best?.id;
}

export function isPrimaryTabActive(
  pathname: string,
  tabId: string,
  tabHref: string,
  activePrimaryId: string | undefined,
): boolean {
  if (tabId === "workbench") return isExactHome(pathname);
  return activePrimaryId === tabId || isNavLeafActive(pathname, tabHref);
}
