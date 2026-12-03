import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import localFont from "next/font/local";
import { headers } from "next/headers";
import { AppShell } from "@/components/layout/app-shell";
import { HideNextDevBadge } from "@/components/dev/hide-next-dev-badge";
import "./globals.css";

const plexSans = localFont({
  src: [
    {
      path: "../fonts/ibm-plex-sans/ibm-plex-sans-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../fonts/ibm-plex-sans/ibm-plex-sans-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../fonts/ibm-plex-sans/ibm-plex-sans-latin-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
  ],
  variable: "--font-sans-face",
  display: "swap",
});

const plexMono = localFont({
  src: [
    {
      path: "../fonts/ibm-plex-mono/ibm-plex-mono-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../fonts/ibm-plex-mono/ibm-plex-mono-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
  ],
  variable: "--font-mono-face",
  display: "swap",
});

const urbanist = localFont({
  src: [
    {
      path: "../fonts/urbanist/urbanist-latin-200-normal.woff2",
      weight: "200",
      style: "normal",
    },
    {
      path: "../fonts/urbanist/urbanist-latin-300-normal.woff2",
      weight: "300",
      style: "normal",
    },
    {
      path: "../fonts/urbanist/urbanist-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../fonts/urbanist/urbanist-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
  ],
  variable: "--font-display-face",
  display: "swap",
});

export const metadata: Metadata = {
  title: "三兄弟咖啡 · 烘焙台账",
  description:
    "工作室烘焙台账与曲线台：库存守恒、曲线可复现、建议可追溯。",
  applicationName: "三兄弟咖啡",
  appleWebApp: {
    capable: true,
    title: "三兄弟咖啡",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: "#314235",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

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

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = (await headers()).get("x-pathname") ?? "";
  const bareShell = isBareShellPath(pathname);

  return (
    <html lang="zh-CN">
      <body
        className={`${plexSans.variable} ${plexMono.variable} ${urbanist.variable} antialiased`}
        style={
          {
            ["--font-sans"]:
              'var(--font-sans-face), "PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif',
            ["--font-num"]:
              'var(--font-mono-face), var(--font-sans-face), "PingFang SC", system-ui, sans-serif',
            ["--font-mono"]:
              'var(--font-mono-face), ui-monospace, monospace',
            ["--font-display"]:
              'var(--font-display-face), "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
          } as CSSProperties
        }
      >
        <HideNextDevBadge />
        {bareShell ? children : <AppShell>{children}</AppShell>}
      </body>
    </html>
  );
}
