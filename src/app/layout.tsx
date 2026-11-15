import type { Metadata, Viewport } from "next";
import { Fraunces, Source_Sans_3, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import { AppShell } from "@/components/layout/app-shell";
import { HideNextDevBadge } from "@/components/dev/hide-next-dev-badge";
import "./globals.css";

const display = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
});

const sans = Source_Sans_3({
  variable: "--font-sans",
  subsets: ["latin"],
});

const mono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "三兄弟咖啡 · 烘焙一体化管理",
  description:
    "从生豆采购到熟豆出库的烘焙工作室管理平台：库存守恒、曲线可复现、建议可追溯。",
  applicationName: "三兄弟咖啡",
  appleWebApp: {
    capable: true,
    title: "三兄弟咖啡",
    statusBarStyle: "default",
  },
};

// themeColor 宿主 API 需字面色；与 --primary（深咖啡绿）对齐，勿另造色板。
export const viewport: Viewport = {
  themeColor: "#2f4a3d",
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
    pathname === "/login" || pathname.startsWith("/auth");

  return (
    <html lang="zh-CN">
      <body
        className={`${display.variable} ${sans.variable} ${mono.variable} antialiased`}
      >
        <HideNextDevBadge />
        {bareShell ? children : <AppShell>{children}</AppShell>}
      </body>
    </html>
  );
}
