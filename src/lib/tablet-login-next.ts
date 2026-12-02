const BASE = "https://tablet.local";

/**
 * 已登录用户再打开 /login 时的去向。
 * 只有同源、且路径正好是 /tablet 或 /tablet/ 下的 next 才进入平板。
 * 其他 next 仍回到 Web 首页，并丢掉查询串。这是平板专用例外，不是通用登录重写。
 */
export function loggedInLoginDestination(next: string | null): {
  pathname: string;
  search: string;
} {
  const home = { pathname: "/", search: "" };
  if (!next) return home;
  if (
    !next.startsWith("/") ||
    next.startsWith("//") ||
    next.includes("\\") ||
    next.includes("://")
  ) {
    return home;
  }

  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return home;
  }
  if (url.origin !== BASE) return home;
  if (url.pathname !== "/tablet" && !url.pathname.startsWith("/tablet/")) return home;
  return { pathname: url.pathname, search: url.search };
}
