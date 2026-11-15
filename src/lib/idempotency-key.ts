"use client";

import { useState } from "react";

/** 表单打开时生成一次并保持稳定，避免重试/双击换键导致重复扣库存。 */
export function createStableIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  return `${prefix}-${rand}`;
}

/** React：组件挂载时固定幂等键（lazy useState，不在提交时重生）。 */
export function useStableIdempotencyKey(prefix: string): string {
  const [key] = useState(() => createStableIdempotencyKey(prefix));
  return key;
}
