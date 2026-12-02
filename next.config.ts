import type { NextConfig } from "next";

// apps/miniprogram 是独立的微信小程序，不参与 next build，也不挂进 App Router。
const nextConfig: NextConfig = {
  // 允许本机 127.0.0.1 拉 _next 资源（否则仅 SSR，曲线宽停留在服务端默认值）
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  // 关闭旧版开发指示器；新版 Dev Tools 徽章另由预览偏好 disableDevIndicator 关闭
  // （避免挡住移动端底栏「工作台」；应用水合 Issue 已修）
  devIndicators: false,
};

export default nextConfig;
