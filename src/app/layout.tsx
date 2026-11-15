import type { Metadata, Viewport } from "next";
import type { CSSProperties } from "react";
import {
  IBM_Plex_Mono,
  IBM_Plex_Sans,
  Noto_Sans_SC,
  Urbanist,
} from "next/font/google";
import { headers } from "next/headers";
import { AppShell } from "@/components/layout/app-shell";
import { HideNextDevBadge } from "@/components/dev/hide-next-dev-badge";
import "./globals.css";

const plexSans = IBM_Plex_Sans({
  variable: "--font-num-face",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const notoSc = Noto_Sans_SC({
  variable: "--font-sc-face",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-mono-face",
  subsets: ["latin"],
  weight: ["400", "500"],
});

const urbanist = Urbanist({
  variable: "--font-display-face",
  subsets: ["latin"],
  weight: ["200", "300", "400", "500", "600"],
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
  maximumScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const pathname = (await headers()).get("x-pathname") ?? "";
  const bareShell =
    pathname === "/login" ||
    pathname === "/welcome" ||
    pathname.startsWith("/invite") ||
    pathname.startsWith("/auth");

  return (
    <html lang="zh-CN">
      <body
        className={`${plexSans.variable} ${notoSc.variable} ${plexMono.variable} ${urbanist.variable} antialiased`}
        style={
          {
            ["--font-sans"]:
              '"IBM Plex Sans SC", var(--font-sc-face), "Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
            ["--font-num"]:
              'var(--font-num-face), "IBM Plex Sans", var(--font-sc-face), system-ui, sans-serif',
            ["--font-mono"]:
              'var(--font-mono-face), "IBM Plex Mono", ui-monospace, monospace',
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
