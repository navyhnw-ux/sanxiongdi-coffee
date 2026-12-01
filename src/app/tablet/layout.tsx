import type { Metadata, Viewport } from "next";
import { TabletFrame } from "@/components/tablet/tablet-session";
import "./tablet.css";

export const metadata: Metadata = {
  title: "三兄弟咖啡 · 平板跟随",
  applicationName: "烘焙跟随",
  description: "在线只读平板跟随。需要网络，不能离线写入。",
  manifest: "/tablet/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "烘焙跟随",
    statusBarStyle: "default",
  },
  icons: {
    icon: [{ url: "/tablet/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/tablet/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  // 与 globals.css 的 --primary 一致。viewport 不能引用 CSS 变量。
  themeColor: "#314235",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function TabletLayout({ children }: { children: React.ReactNode }) {
  return <TabletFrame>{children}</TabletFrame>;
}
