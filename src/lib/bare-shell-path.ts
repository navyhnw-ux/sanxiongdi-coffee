/** Paths that do not use the authenticated workspace AppShell. */
export function isBareShellPath(pathname: string): boolean {
  return (
    pathname === "/pricing" ||
    pathname === "/login" ||
    pathname === "/welcome" ||
    pathname === "/reset-password" ||
    pathname === "/tablet" ||
    pathname.startsWith("/tablet/") ||
    pathname.startsWith("/invite") ||
    pathname.startsWith("/auth")
  );
}
