import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "三兄弟咖啡 · 平板豆单",
  description: "商家更新在售豆单和预烘焙订单进度。不是顾客端。",
};

export const viewport: Viewport = {
  themeColor: "#314235",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function TabletLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-background text-foreground">{children}</div>;
}
