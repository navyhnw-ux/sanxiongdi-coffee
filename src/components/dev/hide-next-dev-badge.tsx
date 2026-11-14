"use client";

import { useEffect } from "react";

/**
 * 开发预览：关闭 Next Dev Tools 左下角 N 徽章，避免挡住移动端底栏。
 * 生产构建不会加载此逻辑的副作用路径（NODE_ENV）。
 */
export function HideNextDevBadge() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    void fetch("/__nextjs_devtools_config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ disableDevIndicator: true }),
    }).catch(() => {
      // 忽略：旧版 Next 或端点不可用时不影响业务
    });
  }, []);
  return null;
}
