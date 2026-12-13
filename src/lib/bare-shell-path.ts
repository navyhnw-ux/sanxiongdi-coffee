/**
 * 不包 AppShell 的路径。
 * `/tablet` 只匹配精确路径或 `/tablet/` 子路径，避免命中 `/tabletsomething`。
 * `/login`、`/welcome`、`/invite`、`/auth` 的原有判断保持不变。
 */
export function isBareShellPath(pathname: string): boolean {
  return (
    pathname === "/login" ||
    pathname === "/welcome" ||
    pathname === "/reset-password" ||
    pathname === "/tablet" ||
    pathname.startsWith("/tablet/") ||
    pathname.startsWith("/invite") ||
    pathname.startsWith("/auth")
  );
}
