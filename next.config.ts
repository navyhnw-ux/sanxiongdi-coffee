import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 允许本机 127.0.0.1 拉 _next 资源（否则仅 SSR，曲线宽停留在服务端默认值）
  allowedDevOrigins: ["127.0.0.1", "localhost"],
};

export default nextConfig;
