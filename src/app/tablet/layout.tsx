import type { Metadata, Viewport } from "next";
import { StudioMembershipProvider } from "@/components/layout/studio-membership-context";
import { TabletFrame } from "@/components/tablet/tablet-session";
import "./tablet.css";

export const metadata: Metadata = {
  title: "三兄弟咖啡 · iPad 工作台",
  applicationName: "三兄弟咖啡",
  description: "烘焙工作室与门店的生产销售终端。写入走工作室既有权限，断网不报成功。",
  manifest: "/tablet/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "三兄弟咖啡",
    statusBarStyle: "default",
  },
  icons: {
    icon: [{ url: "/tablet/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/tablet/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  // 平板壳层森林绿。viewport 不能引用 CSS 变量，也不改 Web 工作台令牌。
  themeColor: "#173F35",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function TabletLayout({ children }: { children: React.ReactNode }) {
  return (
    <TabletFrame>
      <StudioMembershipProvider>{children}</StudioMembershipProvider>
    </TabletFrame>
  );
}
